export default function Loading() {
  return (
    <div className="br-state-page" role="status" aria-live="polite">
      <div className="br-state-card">
        <div className="br-state-orb" aria-hidden="true" />
        <p className="br-mono-tag br-c-accent">BRIEFREADY</p>
        <p className="br-state-text">Loading workspace…</p>
      </div>
    </div>
  );
}
