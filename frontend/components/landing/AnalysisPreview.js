import {
  EXAMPLE_REQUEST_TEXT,
  SAMPLE_PREVIEW_SOURCE_LABEL,
} from "@/lib/samplePreview";

export default function AnalysisPreview() {
  return (
    <aside className="cx-dossier" aria-label="Sample preview of BriefReady analysis interface">
      <div className="cx-dossier__bar">
        <span>{SAMPLE_PREVIEW_SOURCE_LABEL}</span>
        <span className="cx-pill cx-pill--amber">Sample Dossier</span>
      </div>

      <div className="cx-dossier__body">
        <div className="cx-dossier__quote">
          <span className="cx-dossier__quote-label">[ INPUT ] // Raw Client Message</span>
          <p>&ldquo;{EXAMPLE_REQUEST_TEXT}&rdquo;</p>
        </div>

        <div className="cx-dossier__buckets">
          <div className="cx-dossier__bucket cx-dossier__bucket--confirmed">
            <div className="cx-dossier__bucket-head">
              <span>01 · Confirmed (Quoted)</span>
              <span className="cx-dossier__count">3</span>
            </div>
            <ul>
              <li>Website deliverable</li>
              <li>User login capability</li>
              <li>Payment capability</li>
            </ul>
          </div>

          <div className="cx-dossier__bucket cx-dossier__bucket--unclear">
            <div className="cx-dossier__bucket-head">
              <span>02 · Unclear (Needs Scope)</span>
              <span className="cx-dossier__count">3</span>
            </div>
            <ul>
              <li>&ldquo;Modern&rdquo; design direction</li>
              <li>&ldquo;Quickly&rdquo; timeline target</li>
              <li>Login &amp; payment scope</li>
            </ul>
          </div>

          <div className="cx-dossier__bucket cx-dossier__bucket--missing">
            <div className="cx-dossier__bucket-head">
              <span>03 · Missing (To Be Confirmed)</span>
              <span className="cx-dossier__count">3</span>
            </div>
            <ul>
              <li>Expected delivery deadline</li>
              <li>Required page list</li>
              <li>Provider &amp; ownership</li>
            </ul>
          </div>
        </div>
      </div>
    </aside>
  );
}
