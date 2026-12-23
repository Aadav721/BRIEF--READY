const VARIANT_CLASSES = {
  connected: "status-badge--connected",
  confirmed: "status-badge--connected",
  connecting: "status-badge--connecting",
  unclear: "status-badge--connecting",
  unavailable: "status-badge--unavailable",
  missing: "status-badge--unavailable",
  neutral: "status-badge--neutral",
  accent: "status-badge--accent",
};

export default function StatusBadge({ label, variant = "neutral", className = "" }) {
  const variantClass = VARIANT_CLASSES[variant] ?? VARIANT_CLASSES.neutral;

  return (
    <span className={`status-badge ${variantClass} ${className}`.trim()} role="status">
      <span className="status-badge__dot" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}
