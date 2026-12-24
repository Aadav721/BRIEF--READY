"use client";

import { useEffect, useState } from "react";
import WorkspaceShell from "@/components/layout/WorkspaceShell";
import RoleGuard from "@/components/auth/RoleGuard";
import Toast from "@/components/common/Toast";
import { useAuth } from "@/components/providers/AuthProvider";
import { listOpenOpportunities, listSelections } from "@/lib/api";
import { askProjectAssistant } from "@/lib/collabApi";

const SUGGESTED_QUESTIONS = [
  "What exactly should I build?",
  "Which deliverables are expected?",
  "What skills are required?",
  "What should I complete first?",
  "Which requirements need clarification?",
];

function AssistantContent() {
  const { getAccessToken } = useAuth();
  const [projects, setProjects] = useState([]);
  const [projectId, setProjectId] = useState("");
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState(null);
  const [asking, setAsking] = useState(false);
  const [toast, setToast] = useState(null);

  useEffect(() => {
    (async () => {
      const token = await getAccessToken();
      if (!token) return;
      const [sRes, oRes] = await Promise.all([listSelections(token), listOpenOpportunities(token)]);
      const seen = new Set();
      const merged = [];
      (sRes.ok ? sRes.data?.selections || [] : []).forEach((s) => {
        if (!seen.has(s.project_id)) { seen.add(s.project_id); merged.push({ id: s.project_id, label: `[Assigned] ${s.shared_project_title}` }); }
      });
      (oRes.ok ? oRes.data?.opportunities || [] : []).forEach((o) => {
        if (!seen.has(o.project_id)) { seen.add(o.project_id); merged.push({ id: o.project_id, label: `[Open] ${o.title}` }); }
      });
      setProjects(merged);
      if (merged[0]) setProjectId(merged[0].id);
    })();
  }, [getAccessToken]);

  const handleAsk = async (qText) => {
    const q = (qText ?? question).trim();
    if (!projectId || q.length < 3 || asking) return;
    setAsking(true);
    try {
      const token = await getAccessToken();
      if (!token) return;
      const res = await askProjectAssistant(projectId, q, token);
      if (!res.ok) {
        setToast({ type: "error", message: res.error || "Assistant request failed." });
        return;
      }
      setAnswer(res.data);
    } finally {
      setAsking(false);
    }
  };

  return (
    <div className="analysis-stack">
      <div className="notice-box notice-box--info" role="note">
        <p><strong>Read-Only Assistant:</strong> Answers strictly from client-approved project briefs and assigned milestones. Cannot generate new client briefs or modify requirements.</p>
      </div>

      <section className="card analysis-stack">
        <h2 className="card-title">Ask About an Approved Project Brief</h2>
        {projects.length === 0 ? (
          <p className="tbc-line">No open or assigned client projects available yet.</p>
        ) : (
          <>
            <select className="select-input" value={projectId} onChange={(e) => setProjectId(e.target.value)}>
              {projects.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
            </select>
            <div className="badge-row">
              {SUGGESTED_QUESTIONS.map((sq) => (
                <button key={sq} type="button" className="btn btn--ghost btn--sm" onClick={() => { setQuestion(sq); handleAsk(sq); }}>{sq}</button>
              ))}
            </div>
            <form className="inline-add-form" onSubmit={(e) => { e.preventDefault(); handleAsk(); }}>
              <input className="text-input" placeholder="Ask a question about deliverables, priorities, or clarifications…" value={question} onChange={(e) => setQuestion(e.target.value)} />
              <button type="submit" className="btn btn--primary btn--sm" disabled={asking || !question.trim()}>{asking ? "Thinking…" : "Ask Assistant"}</button>
            </form>
          </>
        )}
      </section>

      {answer?.response && (
        <section className="card analysis-stack">
          <h2 className="card-title">Assistant Explanation</h2>
          <p className="project-row-card__desc">{answer.response.answer}</p>
          <div className="analysis-report-grid">
            {answer.response.expected_deliverables?.length > 0 && (
              <div className="report-panel"><h3>Expected Deliverables</h3><ul className="plain-list">{answer.response.expected_deliverables.map((d, i) => <li key={i}>{d}</li>)}</ul></div>
            )}
            {answer.response.recommended_first_steps?.length > 0 && (
              <div className="report-panel"><h3>Recommended First Steps</h3><ul className="plain-list">{answer.response.recommended_first_steps.map((s, i) => <li key={i}>{s}</li>)}</ul></div>
            )}
            {answer.response.clarifications_needed?.length > 0 && (
              <div className="report-panel"><h3>Clarifications Needed</h3><ul className="plain-list">{answer.response.clarifications_needed.map((c, i) => <li key={i}>{c}</li>)}</ul></div>
            )}
          </div>
          {answer.response.potential_difficulties?.length > 0 && (
            <div><strong>Potential Difficulties</strong><ul className="plain-list">{answer.response.potential_difficulties.map((d, i) => <li key={i}>{d}</li>)}</ul></div>
          )}
        </section>
      )}
      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}

export default function FreelancerAssistantPage() {
  return (
    <WorkspaceShell
      title="AI Project Understanding Assistant"
      description="Understand approved project briefs, deliverables, priorities, and dependencies — strictly read-only."
      breadcrumbs={[{ label: "Freelancer Dashboard", href: "/freelancer/dashboard" }, { label: "Project Assistant" }]}
    >
      <RoleGuard requiredRole="freelancer"><AssistantContent /></RoleGuard>
    </WorkspaceShell>
  );
}
