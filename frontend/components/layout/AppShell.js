export default function AppShell({ children }) {
  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="app-header-inner">
          <div className="brand-mark" aria-label="BriefReady">
            <span className="brand-dot" aria-hidden="true" />
            <span className="brand-name">BRIEFREADY</span>
          </div>
          <span className="phase-pill">Phase 1 · Initialization</span>
        </div>
      </header>

      <main className="app-main">{children}</main>

      <footer className="app-footer">
        <p>BriefReady Development Environment · Phase 1 Setup</p>
      </footer>
    </div>
  );
}
