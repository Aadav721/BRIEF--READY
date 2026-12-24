"""Multi-stage certificate verification analyzer (Phase 5).

Safety & honesty guarantees:
- Magic-byte file validation (never trusts client MIME header or filename extension).
- OCR / embedded text extraction is explicitly NOT proof of authenticity.
- AI-generated-document signals are heuristic only and can NEVER independently reject
  a certificate (`ai_detection_alone_cannot_reject = True`).
- Official issuer checks are SSRF-safe and never pretend verification succeeded when
  no live issuer verification API is configured.
- `VERIFIED` is emitted ONLY by a real verified official-issuer integration adapter
  (none configured in local dev), so valid submissions enter `PENDING` or `UNVERIFIED`.
- `REJECTED` is emitted ONLY when objective reliable evidence establishes invalidity
  or malicious content (corrupt/spoofed file or embedded executable/script payload).
"""

from __future__ import annotations

import hashlib
import io
import ipaddress
import logging
import re
from datetime import date, timedelta
from typing import Any
from urllib.parse import urlparse

from app.schemas.platform import (
    AIDetectionSignals,
    CertificateAnalysisReport,
    ConsistencyCheckItem,
    ExtractedCertificateFields,
    IssuerVerificationResult,
    TamperSignalItem,
)

logger = logging.getLogger("briefready.certificates.verifier")

ANALYZER_VERSION = "1.0.0"
MAX_CERTIFICATE_BYTES = 5 * 1024 * 1024  # 5 MB
MAX_PROJECT_DOC_BYTES = 10 * 1024 * 1024  # 10 MB

_EDITING_SOFTWARE_MARKERS = (
    "photoshop",
    "gimp",
    "canva",
    "illustrator",
    "coreldraw",
    "paint.net",
    "affinity",
    "sejda",
    "ilovepdf",
    "smallpdf",
    "pdfescape",
    "figma",
)

_PLACEHOLDER_MARKERS = (
    "lorem ipsum",
    "sample certificate",
    "certificate template",
    "your name here",
    "insert name",
)

_KNOWN_ISSUER_DOMAINS: tuple[str, ...] = (
    "coursera.org",
    "credly.com",
    "credential.net",
    "certificates.cs50.io",
    "edx.org",
    "aws.amazon.com",
    "learn.microsoft.com",
    "cloud.google.com",
    "skilljar.com",
    "udemy.com",
    "hackerrank.com",
    "datacamp.com",
    "oracle.com",
    "cisco.com",
)

_PDF_DANGEROUS_TOKENS = (
    b"/JavaScript",
    b"/JS ",
    b"/JS(",
    b"/JS<",
    b"/Launch",
    b"/EmbeddedFile",
)


def detect_magic_mime(data: bytes) -> tuple[str | None, str | None]:
    """Return (mime_type, safe_extension) from raw file magic bytes only."""
    if data.startswith(b"%PDF-"):
        return "application/pdf", "pdf"
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png", "png"
    if data.startswith(b"\xff\xd8\xff"):
        return "image/jpeg", "jpg"
    return None, None


def detect_project_doc_mime(data: bytes, filename: str) -> tuple[str | None, str | None]:
    """Detect allowed supporting document types (PDF/PNG/JPEG/TXT/MD)."""
    mime, ext = detect_magic_mime(data)
    if mime:
        return mime, ext
    lower = (filename or "").lower()
    if lower.endswith(".md") or lower.endswith(".txt"):
        # Ensure it's valid UTF-8 text without NUL bytes.
        if b"\x00" in data[:4096]:
            return None, None
        try:
            data[:8192].decode("utf-8")
        except UnicodeDecodeError:
            return None, None
        if lower.endswith(".md"):
            return "text/markdown", "md"
        return "text/plain", "txt"
    return None, None


def sanitize_filename(filename: str) -> str:
    """Keep only a safe single-segment basename (never trusted as storage path)."""
    raw = (filename or "document").replace("\\", "/").split("/")[-1]
    cleaned = re.sub(r"[^A-Za-z0-9._ -]", "_", raw).strip(" .")
    return (cleaned or "document")[:200]


def _normalize_compare(value: str | None) -> str:
    if not value:
        return ""
    return re.sub(r"\s+", " ", re.sub(r"[^a-z0-9 ]+", " ", value.lower())).strip()


def _parse_pdf_date(raw: str | None) -> str | None:
    if not raw or not isinstance(raw, str):
        return None
    m = re.search(r"D:(\d{4})(\d{2})(\d{2})", raw)
    if not m:
        return None
    return f"{m.group(1)}-{m.group(2)}-{m.group(3)}"


def validate_issuer_url(raw_url: str | None) -> IssuerVerificationResult:
    """SSRF-safe validation and allowlist matching for official issuer verification URLs."""
    if not raw_url or not raw_url.strip():
        return IssuerVerificationResult(
            status="NOT_PROVIDED",
            checked_url=None,
            recognized_domain=None,
            note="No official issuer verification URL was supplied; manual review or issuer lookup is required.",
        )

    url = raw_url.strip()
    if any(ch in url for ch in ("\r", "\n", "\t", " ")):
        return IssuerVerificationResult(
            status="INVALID_URL",
            checked_url=None,
            recognized_domain=None,
            note="Verification URL contains invalid whitespace or control characters.",
        )

    parsed = urlparse(url)
    if parsed.scheme.lower() != "https" or not parsed.hostname:
        return IssuerVerificationResult(
            status="INVALID_URL",
            checked_url=None,
            recognized_domain=None,
            note="Official verification URL must use https:// with a valid public domain.",
        )
    if parsed.username or parsed.password:
        return IssuerVerificationResult(
            status="INVALID_URL",
            checked_url=None,
            recognized_domain=None,
            note="Verification URL cannot contain embedded credentials.",
        )
    if parsed.port not in (None, 443):
        return IssuerVerificationResult(
            status="INVALID_URL",
            checked_url=None,
            recognized_domain=None,
            note="Verification URL must use the standard HTTPS port (443).",
        )

    host = parsed.hostname.lower().rstrip(".")
    if host == "localhost" or host.endswith((".local", ".internal", ".invalid")):
        return IssuerVerificationResult(
            status="INVALID_URL",
            checked_url=None,
            recognized_domain=None,
            note="Private or local hostnames are blocked for security.",
        )
    try:
        ip = ipaddress.ip_address(host)
        if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved or ip.is_multicast:
            return IssuerVerificationResult(
                status="INVALID_URL",
                checked_url=None,
                recognized_domain=None,
                note="Private or reserved IP addresses are blocked for security.",
            )
    except ValueError:
        pass

    matched_domain = next(
        (d for d in _KNOWN_ISSUER_DOMAINS if host == d or host.endswith(f".{d}")),
        None,
    )
    if matched_domain:
        return IssuerVerificationResult(
            status="DOMAIN_RECOGNIZED_UNVERIFIED",
            checked_url=url,
            recognized_domain=matched_domain,
            note=(
                f"Recognized official issuer domain ({matched_domain}), but no automated issuer "
                "API check is currently configured. Manual confirmation is required before "
                "assigning VERIFIED status."
            ),
        )

    return IssuerVerificationResult(
        status="MANUAL_REQUIRED",
        checked_url=url,
        recognized_domain=None,
        note=(
            "HTTPS URL format is valid, but this domain is not connected to an automated issuer "
            "verification adapter. Manual reviewer verification is required."
        ),
    )


def _extract_fields_from_text(text: str, claimed_url: str | None) -> ExtractedCertificateFields:
    """Deterministic field extraction from OCR/embedded text (never invented)."""
    notes: list[str] = []
    if not text or not text.strip():
        return ExtractedCertificateFields(
            issuer_verification_url=claimed_url,
            extraction_notes=["No readable embedded text found in the uploaded file."],
        )

    cleaned = re.sub(r"[ \t]+", " ", text)
    cred_id = None
    id_match = re.search(
        r"(?:certificate\s*(?:id|no|number|#)|credential\s*(?:id|number|#)|id\s*[:#])\s*[:#]?\s*([A-Z0-9][A-Z0-9\-_]{3,40})",
        cleaned,
        flags=re.IGNORECASE,
    )
    if id_match:
        cred_id = id_match.group(1).strip()

    issue_date_str = None
    iso_match = re.search(r"\b(20\d{2}-\d{2}-\d{2})\b", cleaned)
    if iso_match:
        issue_date_str = iso_match.group(1)
    else:
        month_match = re.search(
            r"\b((?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{1,2},?\s+20\d{2})\b",
            cleaned,
            flags=re.IGNORECASE,
        )
        if month_match:
            issue_date_str = month_match.group(1)

    expiry_date_str = None
    exp_match = re.search(
        r"(?:expir(?:es|y|ation)|valid\s+(?:until|thru|through))\s*[:#\-]?\s*(20\d{2}-\d{2}-\d{2}|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{1,2},?\s+20\d{2})",
        cleaned,
        flags=re.IGNORECASE,
    )
    if exp_match:
        expiry_date_str = exp_match.group(1).strip()

    url_found = claimed_url
    if not url_found:
        url_match = re.search(r"https://[^\s)>\]]+", cleaned)
        if url_match:
            url_found = url_match.group(0).rstrip(".,;:")

    lines = [ln.strip() for ln in text.splitlines() if ln.strip()]
    holder_name = None
    for i, ln in enumerate(lines):
        if re.search(r"(?:certif(?:y|ies)\s+that|awarded\s+to|presented\s+to|this\s+is\s+to\s+certify)", ln, re.I):
            if i + 1 < len(lines) and 2 <= len(lines[i + 1]) <= 80:
                holder_name = lines[i + 1]
                break

    issuer = None
    for ln in lines:
        if re.search(r"(?:issued\s+by|coursera|udemy|credly|aws|microsoft|google|university|institute|academy|edx|oracle|cisco)", ln, re.I):
            if 2 <= len(ln) <= 120:
                issuer = ln
                break

    title = None
    for ln in lines:
        if re.search(r"(?:certificate|certification|specialist|developer|architect|associate|professional|course|diploma|bootcamp)", ln, re.I):
            if 4 <= len(ln) <= 140:
                title = ln
                break

    notes.append("Deterministic text extraction completed. OCR/text extraction alone is NOT proof of authenticity.")
    return ExtractedCertificateFields(
        holder_name=holder_name,
        issuing_organization=issuer,
        certificate_title=title,
        issue_date=issue_date_str,
        expiry_date=expiry_date_str,
        credential_id=cred_id,
        issuer_verification_url=url_found,
        extraction_notes=notes,
    )


def _inspect_pdf(data: bytes) -> tuple[str, list[TamperSignalItem], bool, str | None]:
    """Return (extracted_text, tamper_signals, confirmed_malicious_or_corrupt, rejection_reason)."""
    signals: list[TamperSignalItem] = []

    # Check raw PDF bytes for high-risk executable/script actions.
    for token in _PDF_DANGEROUS_TOKENS:
        if token in data:
            signals.append(
                TamperSignalItem(
                    code="pdf_active_content",
                    severity="CRITICAL",
                    message=f"PDF contains disallowed active/embedded token ({token.decode('ascii', errors='ignore').strip()}).",
                )
            )
            return (
                "",
                signals,
                True,
                "PDF rejected because it contains embedded active scripts, launch actions, or embedded executable attachments.",
            )

    eof_count = data.count(b"%%EOF")
    if eof_count > 1:
        signals.append(
            TamperSignalItem(
                code="pdf_incremental_updates",
                severity="WARNING",
                message=f"PDF contains {eof_count} revision markers (%%EOF), indicating incremental saves or later edits.",
            )
        )

    try:
        from pypdf import PdfReader

        reader = PdfReader(io.BytesIO(data), strict=False)
        if reader.is_encrypted:
            signals.append(
                TamperSignalItem(
                    code="pdf_encrypted",
                    severity="WARNING",
                    message="PDF is encrypted/password-protected and cannot be inspected automatically.",
                )
            )
            return "", signals, False, None

        page_count = len(reader.pages)
        if page_count == 0 or page_count > 20:
            signals.append(
                TamperSignalItem(
                    code="pdf_unusual_page_count",
                    severity="WARNING",
                    message=f"Certificate PDF has an unexpected page count ({page_count}).",
                )
            )

        meta = reader.metadata or {}
        producer = str(meta.get("/Producer") or "")
        creator = str(meta.get("/Creator") or "")
        combined_sw = f"{producer} {creator}".lower()
        for marker in _EDITING_SOFTWARE_MARKERS:
            if marker in combined_sw:
                signals.append(
                    TamperSignalItem(
                        code="editor_software_metadata",
                        severity="WARNING",
                        message=f"Document metadata references editing/design software ({marker}). Requires review; not standalone proof of fraud.",
                    )
                )
                break

        created = _parse_pdf_date(str(meta.get("/CreationDate") or ""))
        modified = _parse_pdf_date(str(meta.get("/ModDate") or ""))
        if created and modified and modified > created:
            signals.append(
                TamperSignalItem(
                    code="pdf_modified_after_creation",
                    severity="WARNING",
                    message=f"PDF ModDate ({modified}) is later than CreationDate ({created}).",
                )
            )

        if not producer.strip() and not creator.strip():
            signals.append(
                TamperSignalItem(
                    code="pdf_missing_metadata",
                    severity="INFO",
                    message="PDF has no Producer/Creator metadata (common on stripped exports, also seen on regenerated files).",
                )
            )

        texts = []
        for idx in range(min(page_count, 5)):
            page_text = reader.pages[idx].extract_text() or ""
            if page_text.strip():
                texts.append(page_text)
        return "\n".join(texts), signals, False, None
    except Exception as exc:
        logger.warning("PDF parse error (type=%s)", type(exc).__name__)
        signals.append(
            TamperSignalItem(
                code="pdf_corrupt",
                severity="CRITICAL",
                message="Uploaded PDF could not be parsed as a valid PDF document.",
            )
        )
        return "", signals, True, "Uploaded file could not be validated as a readable PDF document."


def _inspect_image(data: bytes, expected_mime: str) -> tuple[list[TamperSignalItem], bool, str | None]:
    signals: list[TamperSignalItem] = []
    try:
        from PIL import ExifTags, Image

        with Image.open(io.BytesIO(data)) as verify_img:
            img_format = (verify_img.format or "").upper()
            width, height = verify_img.size
            verify_img.verify()
        with Image.open(io.BytesIO(data)) as meta_img:
            exif = meta_img.getexif()
    except Exception as exc:
        logger.warning("Image parse error (type=%s)", type(exc).__name__)
        signals.append(
            TamperSignalItem(
                code="image_corrupt",
                severity="CRITICAL",
                message="Uploaded image file is corrupt or unreadable.",
            )
        )
        return signals, True, "Uploaded image failed integrity decoding."

    if expected_mime == "image/png" and img_format != "PNG":
        signals.append(TamperSignalItem(code="mime_mismatch", severity="CRITICAL", message="File header does not match PNG image format."))
        return signals, True, "File content does not match a valid PNG image."
    if expected_mime == "image/jpeg" and img_format != "JPEG":
        signals.append(TamperSignalItem(code="mime_mismatch", severity="CRITICAL", message="File header does not match JPEG image format."))
        return signals, True, "File content does not match a valid JPEG image."

    if width < 300 or height < 200:
        signals.append(
            TamperSignalItem(
                code="low_resolution_image",
                severity="WARNING",
                message=f"Image resolution is very low ({width}x{height}px); text may be unreliable for review.",
            )
        )

    if exif:
        for tag_id, val in exif.items():
            tag_name = ExifTags.TAGS.get(tag_id, "")
            if tag_name == "Software" and isinstance(val, str):
                low = val.lower()
                if any(m in low for m in _EDITING_SOFTWARE_MARKERS):
                    signals.append(
                        TamperSignalItem(
                            code="image_editor_exif",
                            severity="WARNING",
                            message="Image EXIF metadata indicates editing software. Requires manual review; not standalone proof of fraud.",
                        )
                    )
                    break
    else:
        signals.append(
            TamperSignalItem(
                code="image_no_exif",
                severity="INFO",
                message="Image contains no EXIF metadata (normal for screenshots and downloaded PNG/JPEG files).",
            )
        )

    return signals, False, None


def _build_consistency_checks(
    *,
    profile_display_name: str,
    claimed_title: str,
    claimed_issuer: str,
    claimed_credential_id: str | None,
    claimed_issue_date: date | None,
    claimed_expiry_date: date | None,
    extracted: ExtractedCertificateFields,
    full_text: str,
) -> list[ConsistencyCheckItem]:
    checks: list[ConsistencyCheckItem] = []
    norm_text = _normalize_compare(full_text)

    if not norm_text:
        checks.append(
            ConsistencyCheckItem(
                field="document_text",
                claimed=claimed_title,
                extracted=None,
                status="UNREADABLE",
                note="No embedded text was readable without external OCR; manual visual review required.",
            )
        )
        return checks

    # Holder name vs freelancer display name
    norm_profile = _normalize_compare(profile_display_name)
    if norm_profile:
        name_found = norm_profile in norm_text or (
            extracted.holder_name is not None and norm_profile in _normalize_compare(extracted.holder_name)
        )
        checks.append(
            ConsistencyCheckItem(
                field="holder_name",
                claimed=profile_display_name,
                extracted=extracted.holder_name,
                status="MATCH" if name_found else "MISMATCH",
                note=(
                    "Profile display name appears in the extracted certificate text."
                    if name_found
                    else "Profile display name was not matched verbatim in extracted text; reviewer should check."
                ),
            )
        )

    # Issuing organization
    norm_issuer = _normalize_compare(claimed_issuer)
    issuer_found = bool(norm_issuer and norm_issuer in norm_text)
    checks.append(
        ConsistencyCheckItem(
            field="issuing_organization",
            claimed=claimed_issuer,
            extracted=extracted.issuing_organization,
            status="MATCH" if issuer_found else "MISSING",
            note=(
                "Claimed issuing organization appears in extracted text."
                if issuer_found
                else "Claimed issuer was not matched directly in extracted text; requires review."
            ),
        )
    )

    # Title
    norm_title = _normalize_compare(claimed_title)
    title_words = [w for w in norm_title.split() if len(w) >= 4]
    title_hits = sum(1 for w in title_words if w in norm_text) if title_words else 0
    title_ok = bool(title_words and (title_hits / len(title_words)) >= 0.5)
    checks.append(
        ConsistencyCheckItem(
            field="certificate_title",
            claimed=claimed_title,
            extracted=extracted.certificate_title,
            status="MATCH" if title_ok else "MISSING",
            note=(
                "Certificate title keywords matched extracted text."
                if title_ok
                else "Claimed title did not strongly match extracted text."
            ),
        )
    )

    # Credential ID
    if claimed_credential_id and claimed_credential_id.strip():
        cid = claimed_credential_id.strip().lower()
        cid_match = cid in full_text.lower()
        checks.append(
            ConsistencyCheckItem(
                field="credential_id",
                claimed=claimed_credential_id.strip(),
                extracted=extracted.credential_id,
                status="MATCH" if cid_match else "MISMATCH",
                note=(
                    "Claimed credential ID appears in extracted text."
                    if cid_match
                    else "Claimed credential ID was not found in extracted text."
                ),
            )
        )
    else:
        checks.append(
            ConsistencyCheckItem(
                field="credential_id",
                claimed=None,
                extracted=extracted.credential_id,
                status="MISSING",
                note="No credential ID provided; adding one helps issuer verification.",
            )
        )

    # Date sanity checks
    today = date.today()
    if claimed_issue_date and claimed_issue_date > today + timedelta(days=7):
        checks.append(
            ConsistencyCheckItem(
                field="issue_date",
                claimed=claimed_issue_date.isoformat(),
                extracted=extracted.issue_date,
                status="MISMATCH",
                note="Issue date is in the future and requires manual review.",
            )
        )
    elif claimed_expiry_date and claimed_expiry_date < today:
        checks.append(
            ConsistencyCheckItem(
                field="expiry_date",
                claimed=claimed_expiry_date.isoformat(),
                extracted=None,
                status="MISMATCH",
                note="Certificate appears expired based on supplied expiry date.",
            )
        )

    return checks


def _evaluate_ai_signals(full_text: str, tamper_signals: list[TamperSignalItem]) -> AIDetectionSignals:
    """Heuristic-only signals; explicitly CANNOT independently reject any submission."""
    signals: list[str] = []
    lower = (full_text or "").lower()
    for marker in _PLACEHOLDER_MARKERS:
        if marker in lower:
            signals.append(f"Contains template/placeholder wording ('{marker}').")
    if any(s.code in ("editor_software_metadata", "image_editor_exif") for s in tamper_signals):
        signals.append("Design/editing software metadata detected (requires human review, not proof of fake).")
    if not lower.strip():
        return AIDetectionSignals(
            assessment="NOT_EVALUATED",
            signals=["No embedded text available for heuristic review."],
        )
    return AIDetectionSignals(
        assessment="SUSPICIOUS_REQUIRES_REVIEW" if signals else "NO_STRONG_SIGNAL",
        signals=signals,
    )


def analyze_certificate_bytes(
    *,
    file_bytes: bytes,
    filename: str,
    profile_display_name: str,
    claimed_title: str,
    claimed_issuer: str,
    claimed_credential_id: str | None = None,
    claimed_issue_date: date | None = None,
    claimed_expiry_date: date | None = None,
    claimed_verification_url: str | None = None,
) -> CertificateAnalysisReport:
    """Run deterministic, honest multi-stage certificate verification on raw bytes."""
    if not file_bytes:
        raise ValueError("Uploaded file is empty.")
    if len(file_bytes) > MAX_CERTIFICATE_BYTES:
        raise ValueError("Certificate file exceeds the 5 MB maximum size limit.")

    sha256_hash = hashlib.sha256(file_bytes).hexdigest()
    mime_type, _ext = detect_magic_mime(file_bytes)
    if mime_type is None:
        return CertificateAnalysisReport(
            analyzer_version=ANALYZER_VERSION,
            status_decision="REJECTED",
            verification_method_label="File type rejected",
            summary="File rejected: magic bytes do not match an allowed PDF, PNG, or JPEG certificate format.",
            rejection_reason="Only genuine PDF, PNG, and JPEG files are accepted.",
            ocr_method="none",
            sha256_hash=sha256_hash,
            mime_type="application/octet-stream",
            file_size_bytes=len(file_bytes),
            extracted_fields=ExtractedCertificateFields(),
            consistency_checks=[],
            issuer_verification=validate_issuer_url(claimed_verification_url),
            tamper_signals=[
                TamperSignalItem(
                    code="invalid_magic_bytes",
                    severity="CRITICAL",
                    message="File header failed magic-byte validation for PDF/PNG/JPEG.",
                )
            ],
            ai_detection_signals=AIDetectionSignals(assessment="NOT_EVALUATED", signals=[]),
            reasons=["Unsupported or spoofed file signature detected by server-side magic-byte check."],
        )

    full_text = ""
    ocr_method = "none"
    tamper_signals: list[TamperSignalItem] = []
    confirmed_invalid = False
    rejection_reason: str | None = None

    if mime_type == "application/pdf":
        full_text, tamper_signals, confirmed_invalid, rejection_reason = _inspect_pdf(file_bytes)
        ocr_method = "pypdf_embedded_text" if full_text.strip() else "none_image_or_scanned_pdf"
    else:
        tamper_signals, confirmed_invalid, rejection_reason = _inspect_image(file_bytes, mime_type)
        ocr_method = "image_ocr_not_configured"

    issuer_check = validate_issuer_url(claimed_verification_url)
    extracted = _extract_fields_from_text(full_text, claimed_verification_url)
    consistency = _build_consistency_checks(
        profile_display_name=profile_display_name,
        claimed_title=claimed_title,
        claimed_issuer=claimed_issuer,
        claimed_credential_id=claimed_credential_id,
        claimed_issue_date=claimed_issue_date,
        claimed_expiry_date=claimed_expiry_date,
        extracted=extracted,
        full_text=full_text,
    )
    ai_signals = _evaluate_ai_signals(full_text, tamper_signals)

    reasons: list[str] = []
    if confirmed_invalid:
        reasons.append(rejection_reason or "Confirmed invalid or unsafe document structure.")
        return CertificateAnalysisReport(
            analyzer_version=ANALYZER_VERSION,
            status_decision="REJECTED",
            verification_method_label="Rejected by file integrity check",
            summary=rejection_reason or "Certificate rejected due to confirmed invalid/unsafe file.",
            rejection_reason=rejection_reason,
            ocr_method=ocr_method,
            sha256_hash=sha256_hash,
            mime_type=mime_type,
            file_size_bytes=len(file_bytes),
            extracted_fields=extracted,
            consistency_checks=consistency,
            issuer_verification=issuer_check,
            tamper_signals=tamper_signals,
            ai_detection_signals=ai_signals,
            reasons=reasons,
        )

    # Note: Never emit VERIFIED without a real official issuer verification adapter!
    # Also NEVER emit REJECTED based on AI signals alone (`ai_detection_alone_cannot_reject = True`).
    has_text = bool(full_text.strip())
    has_issuer_evidence = issuer_check.status in ("DOMAIN_RECOGNIZED_UNVERIFIED", "MANUAL_REQUIRED")
    has_mismatch = any(c.status == "MISMATCH" for c in consistency)
    has_warning = any(t.severity == "WARNING" for t in tamper_signals)

    is_expired = bool(claimed_expiry_date and claimed_expiry_date < date.today())
    if is_expired:
        decision = "EXPIRED"
        method_label = "Expired credential"
        summary = (
            f"Submitted expiry date ({claimed_expiry_date.isoformat()}) is in the past. "
            "Marked EXPIRED — upload a renewed credential if available."
        )
        reasons.append("Supplied expiry date has already passed.")
    elif not has_text and not has_issuer_evidence and not (claimed_credential_id and claimed_credential_id.strip()):
        decision = "UNVERIFIED"
        method_label = "Insufficient evidence"
        summary = (
            "Authenticity cannot currently be established: no readable embedded text, credential ID, "
            "or official issuer verification URL was available. Provide an issuer URL or credential ID "
            "for review."
        )
        reasons.append("No embedded text, credential ID, or official verification URL available.")
    else:
        decision = "PENDING"
        method_label = (
            "Pending issuer & manual review"
            if issuer_check.status == "DOMAIN_RECOGNIZED_UNVERIFIED"
            else "Pending manual review"
        )
        reasons.append(
            "Automated issuer API verification is not currently connected; human or official "
            "issuer verification is required before granting VERIFIED status."
        )
        if has_mismatch:
            reasons.append("One or more extracted details did not match profile/claimed metadata; flagged for manual review.")
        if has_warning:
            reasons.append("Document metadata/structure warnings detected; flagged for manual review (not rejected automatically).")
        if ai_signals.assessment == "SUSPICIOUS_REQUIRES_REVIEW":
            reasons.append("Heuristic document signals flagged items for manual review (AI detection alone never rejects).")
        if not has_text:
            reasons.append("File appears to be an image or scanned PDF; automated OCR is unavailable, so manual visual review is required.")
        summary = "Submitted cleanly. Entered PENDING review — automated checks alone never mark a certificate VERIFIED."

    return CertificateAnalysisReport(
        analyzer_version=ANALYZER_VERSION,
        status_decision=decision,
        verification_method_label=method_label,
        summary=summary,
        rejection_reason=None,
        ocr_method=ocr_method,
        sha256_hash=sha256_hash,
        mime_type=mime_type,
        file_size_bytes=len(file_bytes),
        extracted_fields=extracted,
        consistency_checks=consistency,
        issuer_verification=issuer_check,
        tamper_signals=tamper_signals,
        ai_detection_signals=ai_signals,
        reasons=reasons,
    )
