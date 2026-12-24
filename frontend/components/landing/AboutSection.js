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
    <section id="about" className="ed-section">
      <div className="ed-container">
        <div className="ed-eyebrow">
          <span>
            <span className="ed-eyebrow__bracket">[ 05 ]</span> //{" "}
            <strong>TRANSPARENCY &amp; VERIFICATION</strong>
          </span>
          <span>NO BLACK BOXES · NO FAKE METRICS</span>
        </div>

        <div className="ed-kv-list">
          {TRANSPARENCY_ROWS.map((row) => (
            <div key={row.key} className="ed-kv-row">
              <div className="ed-kv-row__key">{row.key}</div>
              <div className={`ed-kv-row__val ${row.muted ? "ed-kv-row__val--muted" : ""}`}>
                {row.value}
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
