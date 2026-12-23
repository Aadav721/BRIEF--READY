import StatusBadge from "@/components/common/StatusBadge";
import {
  CheckCircleIcon,
  AlertTriangleIcon,
  HelpCircleIcon,
} from "@/components/common/Icons";

const TONE_MAP = {
  confirmed: {
    Icon: CheckCircleIcon,
    badgeLabel: "Confirmed",
    className: "req-section--confirmed",
  },
  unclear: {
    Icon: AlertTriangleIcon,
    badgeLabel: "Unclear",
    className: "req-section--unclear",
  },
  missing: {
    Icon: HelpCircleIcon,
    badgeLabel: "Missing",
    className: "req-section--missing",
  },
};

const IMPORTANCE_LABEL = {
  high: "High",
  medium: "Medium",
  low: "Low",
};

export default function RequirementSection({
  tone = "confirmed",
  title,
  description,
  items = [],
  emptyTitle,
  emptyDescription,
  isSample = false,
  isLiveAi = false,
}) {
  const { Icon, badgeLabel, className } = TONE_MAP[tone] ?? TONE_MAP.confirmed;

  return (
    <section className={`card req-section ${className}`} aria-labelledby={`req-${tone}-heading`}>
      <div className="req-section__header">
        <div className="req-section__heading-group">
          <span className="req-section__icon">
            <Icon size={18} />
          </span>
          <div>
            <div className="req-section__title-row">
              <h2 id={`req-${tone}-heading`} className="card-title">
                {title}
              </h2>
              <StatusBadge
                label={isSample ? `${items.length} sample` : `${items.length}`}
                variant={tone}
                className="status-badge--compact"
              />
            </div>
            <p className="card-subtitle">{description}</p>
          </div>
        </div>
        {isSample ? (
          <StatusBadge label="Sample Preview" variant="accent" className="status-badge--compact" />
        ) : isLiveAi ? (
          <StatusBadge
            label={tone === "missing" ? "To Be Confirmed" : "Verbatim Verified"}
            variant={tone === "missing" ? "neutral" : "confirmed"}
            className="status-badge--compact"
          />
        ) : null}
      </div>

      {items.length === 0 ? (
        <div className="bucket-empty">
          <p className="bucket-empty__title">{emptyTitle}</p>
          <p className="bucket-empty__desc">{emptyDescription}</p>
        </div>
      ) : (
        <ul className="req-list">
          {items.map((item, idx) => {
            const heading = item.requirement ?? item.title ?? `Item ${idx + 1}`;
            const excerpt = item.source_excerpt ?? item.sourceExcerpt ?? null;
            const issue = item.issue ?? item.uncertaintyReason ?? null;
            const reason = item.reason ?? null;
            const body = item.description ?? (tone === "missing" ? reason : null);
            const tag = item.importance
              ? `${IMPORTANCE_LABEL[item.importance] ?? item.importance} importance`
              : item.category;

            return (
              <li key={item.id ?? `${tone}-${idx}`} className="req-item">
                <div className="req-item__top">
                  <h3 className="req-item__title">{heading}</h3>
                  {tag && <span className="req-item__category">{tag}</span>}
                </div>

                {body && tone !== "missing" && <p className="req-item__desc">{body}</p>}

                {tone !== "missing" && excerpt && (
                  <div className="req-excerpt">
                    <span className="req-excerpt__label">Exact source excerpt:</span>
                    <blockquote>&ldquo;{excerpt}&rdquo;</blockquote>
                  </div>
                )}

                {tone === "unclear" && issue && (
                  <div className="req-reason">
                    <span className="req-reason__label">Why clarification is needed:</span>
                    <p>{issue}</p>
                  </div>
                )}

                {tone === "missing" && (
                  <div className="req-reason req-reason--missing">
                    <span className="req-reason__label">Why this information matters:</span>
                    <p>{reason ?? item.description}</p>
                  </div>
                )}

                <div className="req-item__footer">
                  <StatusBadge
                    label={tone === "missing" ? "To Be Confirmed" : badgeLabel}
                    variant={tone}
                    className="status-badge--compact"
                  />
                  {isSample ? (
                    <span className="origin-tag origin-tag--sample">Illustrative Sample</span>
                  ) : isLiveAi ? (
                    <span className="origin-tag origin-tag--ai">AI-analysed</span>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
