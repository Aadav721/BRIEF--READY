import {
  EXAMPLE_REQUEST_TEXT,
  SAMPLE_PREVIEW_SOURCE_LABEL,
} from "@/lib/samplePreview";

export default function AnalysisPreview() {
  return (
    <aside className="ed-dossier" aria-label="Sample preview of BriefReady analysis interface">
      <div className="ed-dossier__bar">
        <span>{SAMPLE_PREVIEW_SOURCE_LABEL}</span>
        <span className="ed-dossier__stamp">SAMPLE DOSSIER</span>
      </div>

      <div className="ed-dossier__body">
        <div className="ed-dossier__quote">
          <span className="ed-dossier__quote-label">[ INPUT ] // Raw Client Message</span>
          <p>&ldquo;{EXAMPLE_REQUEST_TEXT}&rdquo;</p>
        </div>

        <div className="ed-dossier__buckets">
          <div className="ed-dossier__bucket ed-dossier__bucket--confirmed">
            <div className="ed-dossier__bucket-head">
              <span>01 · Confirmed (Quoted)</span>
              <span className="ed-dossier__count">3</span>
            </div>
            <ul>
              <li>Website deliverable</li>
              <li>User login capability</li>
              <li>Payment capability</li>
            </ul>
          </div>

          <div className="ed-dossier__bucket ed-dossier__bucket--unclear">
            <div className="ed-dossier__bucket-head">
              <span>02 · Unclear (Needs Scope)</span>
              <span className="ed-dossier__count">3</span>
            </div>
            <ul>
              <li>&ldquo;Modern&rdquo; design direction</li>
              <li>&ldquo;Quickly&rdquo; timeline target</li>
              <li>Login &amp; payment scope</li>
            </ul>
          </div>

          <div className="ed-dossier__bucket ed-dossier__bucket--missing">
            <div className="ed-dossier__bucket-head">
              <span>03 · Missing (To Be Confirmed)</span>
              <span className="ed-dossier__count">3</span>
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
