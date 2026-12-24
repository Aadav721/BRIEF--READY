"use client";

import { useCallback, useEffect, useState } from "react";
import StatusBadge from "@/components/common/StatusBadge";
import Toast from "@/components/common/Toast";
import { useAuth } from "@/components/providers/AuthProvider";
import { listSelections } from "@/lib/api";
import { addDisputeMessage, createDispute, listDisputeMessages, listDisputes } from "@/lib/collabApi";

export default function DisputesCenter() {
  const { getAccessToken } = useAuth();
  const [disputes, setDisputes] = useState([]);
  const [selections, setSelections] = useState([]);
  const [msgsByDispute, setMsgsByDispute] = useState({});
  const [msgDraft, setMsgDraft] = useState({});
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState(null);
  const [form, setForm] = useState({ selection_id: "", category: "SCOPE", description: "", evidence_url: "" });

  const notify = useCallback((type, message) => {
    setToast({ type, message });
    window.setTimeout(() => setToast(null), 2800);
  }, []);

  const refresh = useCallback(async () => {
    const token = await getAccessToken();
    if (!token) return;
    const [dRes, sRes] = await Promise.all([listDisputes(token), listSelections(token)]);
    if (dRes.ok) {
      const list = dRes.data?.disputes || [];
      setDisputes(list);
      setNotice(dRes.data?.resolution_notice || "");
      const entries = await Promise.all(list.map(async (d) => {
        const mr = await listDisputeMessages(d.id, token);
        return [d.id, mr.ok ? mr.data?.messages || [] : []];
      }));
      setMsgsByDispute(Object.fromEntries(entries));
    }
    if (sRes.ok) {
      const sl = sRes.data?.selections || [];
      setSelections(sl);
      setForm((p) => ({ ...p, selection_id: p.selection_id || sl[0]?.id || "" }));
    }
  }, [getAccessToken]);

  useEffect(() => { refresh(); }, [refresh]);

  const handleOpen = async (e) => {
    e.preventDefault();
    if (!form.selection_id) return;
    setSaving(true);
    try {
      const token = await getAccessToken();
      if (!token) return;
      const res = await createDispute(form.selection_id, {
        category: form.category,
        description: form.description,
        evidence_links: form.evidence_url.trim() ? [form.evidence_url.trim()] : [],
      }, token);
      if (!res.ok) { notify("error", res.error || "Unable to submit dispute."); return; }
      setForm((p) => ({ ...p, description: "", evidence_url: "" }));
      notify("success", "Dispute submitted securely for review.");
      refresh();
    } finally {
      setSaving(false);
    }
  };

  const handleReply = async (id) => {
    const body = (msgDraft[id] || "").trim();
    if (!body) return;
    const token = await getAccessToken();
    if (!token) return;
    const res = await addDisputeMessage(id, { body }, token);
    if (!res.ok) { notify("error", res.error || "Failed to post statement."); return; }
    setMsgDraft((p) => ({ ...p, [id]: "" }));
    refresh();
  };

  return (
    <div className="analysis-stack">
      <div className="notice-box notice-box--info" role="note">
        <p><strong>Secure Dispute Governance:</strong> {notice || "Neither clients nor freelancers can unilaterally resolve or close disputes. An authorized platform reviewer is required."}</p>
      </div>

      <section className="card">
        <h2 className="card-title">Submit a Project Dispute</h2>
        {selections.length === 0 ? (
          <p className="tbc-line" style={{ marginTop: "0.75rem" }}>No eligible project collaborations found.</p>
        ) : (
          <form onSubmit={handleOpen} className="brief-form-grid" style={{ marginTop: "0.75rem" }}>
            <div className="form-group">
              <label className="form-label">Project Collaboration</label>
              <select className="select-input" value={form.selection_id} onChange={(e) => setForm({ ...form, selection_id: e.target.value })}>
                {selections.map((s) => <option key={s.id} value={s.id}>{s.shared_project_title}</option>)}
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Category</label>
              <select className="select-input" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
                {["SCOPE", "QUALITY", "DEADLINE", "COMMUNICATION", "PAYMENT", "REQUIREMENTS", "OTHER"].map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div className="form-group brief-span-full">
              <label className="form-label">Description *</label>
              <textarea className="text-area" required minLength={10} rows={3} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            </div>
            <div className="form-group brief-span-full">
              <label className="form-label">Supporting Evidence Link (optional HTTPS)</label>
              <input className="text-input" type="url" value={form.evidence_url} onChange={(e) => setForm({ ...form, evidence_url: e.target.value })} placeholder="https://..." />
            </div>
            <div className="brief-span-full">
              <button type="submit" className="btn btn--primary btn--sm" disabled={saving}>{saving ? "Submitting…" : "Open Dispute"}</button>
            </div>
          </form>
        )}
      </section>

      <section className="card">
        <h2 className="card-title">My Disputes ({disputes.length})</h2>
        {disputes.length === 0 ? <p className="tbc-line" style={{ marginTop: "0.75rem" }}>No disputes submitted.</p> : (
          <div className="analysis-stack" style={{ marginTop: "0.75rem" }}>
            {disputes.map((d) => {
              const msgs = msgsByDispute[d.id] || [];
              return (
                <article key={d.id} className="project-row-card analysis-stack">
                  <div className="req-section__title-row">
                    <strong>{d.category}</strong>
                    <StatusBadge label={d.status} variant="connecting" className="status-badge--compact" />
                  </div>
                  <p className="project-row-card__desc">{d.description}</p>
                  <p className="card-subtitle">Opened by {d.opened_by_role} · {new Date(d.created_at).toLocaleString()}</p>
                  <div className="project-subblock">
                    <strong>Statements ({msgs.length})</strong>
                    <ul className="brief-item-list" style={{ marginTop: "0.4rem" }}>
                      {msgs.map((m) => <li key={m.id} className="brief-item-row"><span><strong>{m.sender_role}:</strong> {m.body}</span></li>)}
                    </ul>
                    <div className="inline-add-form" style={{ marginTop: "0.5rem" }}>
                      <input className="text-input" placeholder="Add statement or clarification…" value={msgDraft[d.id] || ""} onChange={(e) => setMsgDraft((p) => ({ ...p, [d.id]: e.target.value }))} />
                      <button type="button" className="btn btn--secondary btn--sm" onClick={() => handleReply(d.id)}>Post</button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
