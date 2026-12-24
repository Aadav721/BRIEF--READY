"use client";

import { useState } from "react";
import { sendProjectMessage } from "@/lib/api";

export default function ProjectMessageThread({ selectionId, messages = [], getAccessToken, onSent, notify }) {
  const [body, setBody] = useState("");
  const [sending, setSending] = useState(false);

  const handleSend = async (event) => {
    event.preventDefault();
    const cleaned = body.trim();
    if (!cleaned || sending) return;
    setSending(true);
    try {
      const token = await getAccessToken();
      if (!token) return;
      const res = await sendProjectMessage(selectionId, cleaned, token);
      if (!res.ok) {
        if (notify) notify("error", res.error || "Unable to send message.");
        return;
      }
      setBody("");
      if (onSent) await onSent();
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="project-subblock">
      <strong>Project Messages ({messages.length})</strong>
      {messages.length === 0 ? (
        <p className="card-subtitle" style={{ marginTop: "0.35rem" }}>
          No messages yet. Only the assigned client and freelancer can read or post here.
        </p>
      ) : (
        <ul className="brief-item-list" style={{ marginTop: "0.5rem" }}>
          {messages.map((msg) => (
            <li key={msg.id} className="brief-item-row">
              <div>
                <p>
                  <strong style={{ textTransform: "capitalize" }}>{msg.sender_role}:</strong> {msg.body}
                </p>
                <p className="card-subtitle">
                  {msg.created_at ? new Date(msg.created_at).toLocaleString() : ""}
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}
      <form className="inline-add-form" style={{ marginTop: "0.6rem" }} onSubmit={handleSend}>
        <input
          type="text"
          className="text-input"
          maxLength={2000}
          placeholder="Write a project update or clarification…"
          value={body}
          onChange={(e) => setBody(e.target.value)}
          disabled={sending}
          aria-label="Project message"
        />
        <button type="submit" className="btn btn--secondary btn--sm" disabled={sending || !body.trim()}>
          {sending ? "Sending…" : "Send"}
        </button>
      </form>
    </div>
  );
}
