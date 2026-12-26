export function SkeletonLine({ width = "100%", height = 14, className = "" }) {
  return (
    <span
      className={`br-skeleton ${className}`.trim()}
      style={{ width, height }}
      aria-hidden="true"
    />
  );
}

export function SkeletonCard({ rows = 3, className = "" }) {
  return (
    <div className={`card br-skeleton-card ${className}`.trim()} aria-hidden="true">
      <SkeletonLine width="38%" height={18} />
      {Array.from({ length: rows }).map((_, idx) => (
        <SkeletonLine
          key={idx}
          width={idx === rows - 1 ? "64%" : "100%"}
          height={13}
        />
      ))}
    </div>
  );
}
