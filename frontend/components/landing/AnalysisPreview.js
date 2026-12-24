import StatusBadge from "@/components/common/StatusBadge";
import {
  EXAMPLE_REQUEST_TEXT,
  SAMPLE_PREVIEW_SOURCE_LABEL,
} from "@/lib/samplePreview";
import {
  CheckCircleIcon,
  AlertTriangleIcon,
  HelpCircleIcon,
} from "@/components/common/Icons";

export default function AnalysisPreview() {
  return (
    <div className="preview-frame" aria-label="Sample preview of BriefReady analysis interface">
      <div className="preview-frame__topbar">
        <div className="preview-frame__dots" aria-hidden="true">
          <span />
          <span />
          <span />
        </div>
        <span className="preview-frame__label">{SAMPLE_PREVIEW_SOURCE_LABEL}</span>
      </div>

      <div className="preview-frame__body">
        <div className="preview-input-box">
          <span className="preview-input-box__tag">Example Client Request</span>
          <p className="preview-input-box__text">&ldquo;{EXAMPLE_REQUEST_TEXT}&rdquo;</p>
        </div>

        <div className="preview-grid">
          <div className="preview-bucket preview-bucket--confirmed">
            <div className="preview-bucket__head">
              <CheckCircleIcon size={15} />
              <span>Confirmed</span>
              <StatusBadge label="3" variant="confirmed" className="status-badge--compact" />
            </div>
            <ul>
              <li>Website deliverable</li>
              <li>User login capability</li>
              <li>Payment capability</li>
            </ul>
          </div>

          <div className="preview-bucket preview-bucket--unclear">
            <div className="preview-bucket__head">
              <AlertTriangleIcon size={15} />
              <span>Unclear</span>
              <StatusBadge label="3" variant="unclear" className="status-badge--compact" />
            </div>
            <ul>
              <li>&ldquo;Modern&rdquo; design direction</li>
              <li>&ldquo;Quickly&rdquo; timeline target</li>
              <li>Login &amp; payment scope</li>
            </ul>
          </div>

          <div className="preview-bucket preview-bucket--missing">
            <div className="preview-bucket__head">
              <HelpCircleIcon size={15} />
              <span>Missing</span>
              <StatusBadge label="3" variant="missing" className="status-badge--compact" />
            </div>
            <ul>
              <li>Expected delivery deadline</li>
              <li>Required page list</li>
              <li>Provider &amp; ownership</li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
