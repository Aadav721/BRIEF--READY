import Link from "next/link";
import {
  EXAMPLE_REQUEST_TEXT,
  SAMPLE_PREVIEW_SOURCE_LABEL,
} from "@/lib/samplePreview";

export default function AnalysisPreview() {
  return (
    <article
      className="cx-featured-card cx-spotlight"
      aria-label="Sample preview of BriefReady analysis interface"
    >
      <div className="cx-featured-card__top">
        <span className="cx-pill">Requirement Analysis</span>
        <span className="cx-featured-card__stage">{SAMPLE_PREVIEW_SOURCE_LABEL}</span>
      </div>

      <h3 className="cx-featured-card__title">
        Raw Client Message → Quote-Backed Structured Brief
      </h3>

      <p className="cx-featured-card__quote">
        &ldquo;{EXAMPLE_REQUEST_TEXT}&rdquo;
      </p>

      <div className="cx-featured-card__buckets">
        <div className="cx-mini-bucket cx-mini-bucket--confirmed">
          <div className="cx-mini-bucket__head">
            <span>01 · Confirmed</span>
            <span>3</span>
          </div>
          <ul>
            <li>Website deliverable</li>
            <li>User login capability</li>
            <li>Payment capability</li>
          </ul>
        </div>

        <div className="cx-mini-bucket cx-mini-bucket--unclear">
          <div className="cx-mini-bucket__head">
            <span>02 · Unclear</span>
            <span>3</span>
          </div>
          <ul>
            <li>&ldquo;Modern&rdquo; design direction</li>
            <li>&ldquo;Quickly&rdquo; timeline target</li>
            <li>Login &amp; payment scope</li>
          </ul>
        </div>

        <div className="cx-mini-bucket cx-mini-bucket--missing">
          <div className="cx-mini-bucket__head">
            <span>03 · Missing</span>
            <span>3</span>
          </div>
          <ul>
            <li>Expected delivery deadline</li>
            <li>Required page list</li>
            <li>Provider &amp; ownership</li>
          </ul>
        </div>
      </div>

      <div className="cx-featured-card__foot">
        <Link href="/create" className="cx-text-link">
          <span>Run Live Analysis With Your Request</span>
          <span aria-hidden="true">↗</span>
        </Link>
      </div>
    </article>
  );
}
