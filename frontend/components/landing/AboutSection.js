const TRANSPARENCY_ROWS = [
  {
    key: "AI ENGINE",
    value: "Google Gemini structured analysis with strict verbatim source-excerpt validation.",
    muted: false,
  },
  {
    key: "AUTH & ROLES",
    value: "Supabase Auth with separate Client & Freelancer accounts locked in PostgreSQL.",
    muted: false,
  },
  {
    key: "DATA ISOLATION",
    value: "33 public tables protected by Row Level Security, zero anonymous write policies, and JWT forwarding.",
    muted: true,
  },
  {
    key: "PRIVATE STORAGE",
    value: "Certificates, profile photos, project docs, and attachments live in private buckets with short-lived signed links.",
    muted: true,
  },
  {
    key: "CERTIFICATES",
    value: "Manual review active — OCR and heuristic AI signals never auto-mark a certificate VERIFIED.",
    muted: true,
  },
  {
    key: "AI ESTIMATES",
    value: "Cost, effort, and deliverable checks are planning approximations — never guaranteed prices or automated approvals.",
    muted: true,
  },
];

export default function AboutSection() {
  return (
    <section id="about" className="cx-section">
      <div className="cx-watermark cx-watermark--left" aria-hidden="true">
        TRUST
      </div>
      <div className="cx-container">
        <div className="cx-eyebrow">
          <span className="cx-eyebrow__dot" aria-hidden="true" />
          <span className="cx-eyebrow__rule" aria-hidden="true" />
          <span>05 // Transparency &amp; Verification</span>
        </div>

        <h2 className="cx-section__title">
          No black boxes. <span className="cx-gradient-amber">Zero fake metrics.</span>
        </h2>

        <div className="cx-kv-list">
          {TRANSPARENCY_ROWS.map((row) => (
            <div key={row.key} className="cx-kv-row">
              <div className="cx-kv-row__key">{row.key}</div>
              <div className={`cx-kv-row__val ${row.muted ? "cx-kv-row__val--muted" : ""}`}>
                {row.value}
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
