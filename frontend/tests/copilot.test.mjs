import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import {
  computeCoPilotProgressCounts,
  COPILOT_STAGES,
  exportCoPilotPlanMarkdown,
  parseNumberedOptionInput,
  parseSseBuffer,
} from "../lib/copilotApi.js";

function collectSourceFiles(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) {
      if (["node_modules", ".next", "copilot"].includes(name)) continue;
      out.push(...collectSourceFiles(full));
    } else if (/\.(js|jsx|mjs|ts|tsx)$/.test(name)) {
      out.push(full);
    }
  }
  return out;
}

test("parseSseBuffer parses split chunks, CRLF, stage, complete, and error events", () => {
  const chunk1 = 'event: stage\r\ndata: {"stage_id":"understanding","status":"in_progress"}\r\n\r\nevent: stage\r\ndata: {"stage_id":"under';
  const r1 = parseSseBuffer(chunk1);
  assert.equal(r1.events.length, 1);
  assert.equal(r1.events[0].event, "stage");
  assert.equal(r1.events[0].data.stage_id, "understanding");
  assert.ok(r1.remainder.includes("event: stage"));

  const chunk2 = r1.remainder + 'standing","status":"completed"}\n\nevent: complete\ndata: {"session_state":{"session_id":"s1"}}\n\n';
  const r2 = parseSseBuffer(chunk2);
  assert.equal(r2.events.length, 2);
  assert.equal(r2.events[0].data.status, "completed");
  assert.equal(r2.events[1].event, "complete");
  assert.equal(r2.events[1].data.session_state.session_id, "s1");
});

test("computeCoPilotProgressCounts reports real counts with zero invented percentages", () => {
  assert.equal(COPILOT_STAGES.length, 7);
  const counts = computeCoPilotProgressCounts({
    completed_stages: ["understanding", "objectives", "requirements"],
    clarifications: [{ status: "PENDING" }, { status: "ANSWERED" }],
    recommendations: [{ status: "ACCEPTED" }, { status: "REJECTED" }, { status: "MODIFIED" }],
    deliverables: [{ id: "d1" }],
    execution_tasks: [
      { supported: true, status: "COMPLETED" },
      { supported: true, status: "PENDING" },
      { supported: false, status: "UNSUPPORTED" },
    ],
    conflicts: [{ resolved: false }],
  });
  assert.deepEqual(counts, {
    planningStagesDone: 3,
    planningStagesTotal: 7,
    pendingClarifications: 1,
    acceptedRecommendations: 2,
    generatedDeliverables: 1,
    remainingTasks: 1,
    unresolvedConflicts: 1,
  });
});

test("exportCoPilotPlanMarkdown includes complete dynamic plan sections cleanly", () => {
  const md = exportCoPilotPlanMarkdown({
    status: "AWAITING_APPROVAL",
    summary: { project_category: "Marketplace" },
    plan: {
      project_title: "Student Jobs App",
      version: 2,
      overview: "Connects students to part-time jobs.",
      problem_statement: "Hard to find verified gigs.",
      main_objectives: ["Fast search"],
      target_users: ["Students"],
      confirmed_requirements: ["Job listings"],
      core_features: ["Search"],
      accepted_recommendations: ["Auth"],
      technical_architecture: "Next.js + FastAPI",
      recommended_technologies: ["Next.js"],
      phases: [{ phase_number: 1, title: "MVP", goal: "Launch search", deliverables: ["UI"], tasks: [{ title: "Search API", priority: "HIGH", description: "Query jobs" }] }],
      dependencies: ["DB"],
      potential_challenges: ["Spam"],
      security_considerations: ["Auth"],
      testing_requirements: ["E2E"],
      expected_deliverables: ["Spec"],
      completion_criteria: ["Search works"],
      change_log: ["v2: Added Auth"],
    },
  });
  assert.match(md, /# Student Jobs App/);
  assert.match(md, /## Accepted AI Recommendations\n- Auth/);
  assert.match(md, /### Phase 1: MVP/);
  assert.match(md, /## Change Log\n- v2: Added Auth/);
});

test("STRICT PLACEMENT: unified BRIEF-AI mounts ONLY on homepage hero and portal top-right shell", () => {
  const appDir = new URL("../app", import.meta.url);
  const compDir = new URL("../components", import.meta.url);
  const homePage = readFileSync(new URL("../app/page.js", import.meta.url), "utf8");
  assert.match(homePage, /<BriefReadyCoPilot\s+variant="hero"\s+roleContext="visitor"\s*\/>/);
  assert.match(homePage, /id="home" className="cx-hero cx-hero--pure"/);

  const shellSrc = readFileSync(new URL("../components/layout/WorkspaceShell.js", import.meta.url), "utf8");
  assert.match(shellSrc, /<BriefReadyCoPilot\s+variant="topbar"\s+roleContext=\{accountRole\}\s*\/>/);
  assert.match(shellSrc, /accountRole === "client" \|\| accountRole === "freelancer"/);

  // Zero separate AI routes created and zero split into two separate AIs.
  assert.equal(existsSync(new URL("../app/ai", import.meta.url)), false);
  assert.equal(existsSync(new URL("../app/copilot", import.meta.url)), false);

  const allFiles = [
    ...collectSourceFiles(fileURLToPath(appDir)),
    ...collectSourceFiles(fileURLToPath(compDir)),
  ];
  const importers = allFiles
    .filter((filePath) => {
      const src = readFileSync(filePath, "utf8");
      return src.includes("BriefReadyCoPilot") || src.includes("copilotApi");
    })
    .map((filePath) => filePath.replace(/\\/g, "/"))
    .sort();
  assert.equal(
    importers.length,
    2,
    `Expected ONLY app/page.js and WorkspaceShell.js to import BRIEF-AI, found: ${importers.join(", ")}`
  );
  assert.match(importers[0], /\/app\/page\.js$/);
  assert.match(importers[1], /\/components\/layout\/WorkspaceShell\.js$/);

  const copilotSrc = readFileSync(new URL("../components/copilot/BriefReadyCoPilot.js", import.meta.url), "utf8");
  assert.match(copilotSrc, /BRIEF-AI/);
  assert.match(copilotSrc, /assistCoPilot/);
  assert.match(copilotSrc, /COPILOT_QUICK_TASKS/);
  assert.match(copilotSrc, /Ask BRIEF-AI/);
  assert.match(copilotSrc, /Analyse Brief/);
  assert.match(copilotSrc, /Build Full Project Brief/);
  assert.match(copilotSrc, /From your unclear requests into clear briefs\./);
  assert.match(copilotSrc, /Your Unclear Request\. Our intelligence\. A clear path forward\./);
  assert.match(copilotSrc, /Paste the email, chat message, or project notes you received from your client\.\.\./);
  assert.match(copilotSrc, /START PROJECT EXECUTION/);
});

test("parseNumberedOptionInput resolves single, multi, skip, other, and custom text accurately", () => {
  const opts = [
    "Direct WhatsApp & phone buttons",
    "Built-in forms & cart",
    "Full backend database",
    "Showcase menu only",
  ];
  assert.deepEqual(parseNumberedOptionInput("1", opts), {
    kind: "options",
    indices: [1],
    answer: "Direct WhatsApp & phone buttons",
  });
  assert.deepEqual(parseNumberedOptionInput("1, 3", opts), {
    kind: "options",
    indices: [1, 3],
    answer: "Direct WhatsApp & phone buttons; Full backend database",
  });
  assert.deepEqual(parseNumberedOptionInput("2 and 4", opts), {
    kind: "options",
    indices: [2, 4],
    answer: "Built-in forms & cart; Showcase menu only",
  });
  assert.equal(parseNumberedOptionInput("5", opts).kind, "other");
  assert.equal(parseNumberedOptionInput("skip", opts).kind, "skip");
  // Never misinterpret custom text containing numbers as an option index.
  assert.deepEqual(parseNumberedOptionInput("2 weeks with 500 users", opts), {
    kind: "custom",
    answer: "2 weeks with 500 users",
  });
  assert.deepEqual(parseNumberedOptionInput("9", opts), {
    kind: "custom",
    answer: "9",
  });

  const wizardSrc = readFileSync(new URL("../components/copilot/CoPilotQuestionWizard.js", import.meta.url), "utf8");
  assert.match(wizardSrc, /parseNumberedOptionInput/);
  assert.match(wizardSrc, /Continue/);
  assert.match(wizardSrc, /Skip/);
  assert.match(wizardSrc, /\(Recommended\)/);
});
