import test from "node:test";
import assert from "node:assert/strict";

import { analyzeProjectRequest, checkBackendHealth } from "../lib/api.js";
import { formatBriefAsMarkdown, slugifyFilename, TBC } from "../lib/briefFormatter.js";

const SAMPLE_ANALYSIS_RESPONSE = {
  project_title: "Website with Login and Payments",
  project_summary: "Client wants a modern website with login and payment features.",
  original_request: "Build a modern website quickly with login and payment features.",
  confirmed_requirements: [
    { requirement: "User login", source_excerpt: "with login", importance: "high" },
  ],
  unclear_requirements: [
    {
      requirement: "Fast delivery",
      source_excerpt: "quickly",
      issue: "No date specified.",
      importance: "high",
    },
  ],
  missing_requirements: [
    {
      requirement: "Deadline",
      source_excerpt: null,
      reason: "Needed for scheduling.",
      importance: "high",
      status_label: "To Be Confirmed",
    },
  ],
  deliverables: [{ title: "Login module", description: "Auth flow", status: "pending", origin: "ai" }],
  clarification_questions: [
    {
      question: "What is the expected delivery deadline?",
      priority: "high",
      related_requirement: "Deadline",
      origin: "ai",
    },
  ],
  project_brief: {
    objective: TBC,
    target_audience: TBC,
    scope: [],
    features: ["Login", "Payments"],
    content_requirements: [],
    deadline: TBC,
    acceptance_criteria: [],
    constraints: TBC,
    responsibilities: TBC,
  },
  metadata: {
    provider: "openai",
    model: "gpt-4o-mini",
    prompt_version: "1.0.0",
    excerpt_validation_passed: true,
    regeneration_attempted: false,
    warnings: [],
  },
};

test("analyzeProjectRequest rejects missing backend URL cleanly", async () => {
  const prev = process.env.NEXT_PUBLIC_API_BASE_URL;
  delete process.env.NEXT_PUBLIC_API_BASE_URL;
  try {
    const res = await analyzeProjectRequest({ originalRequest: "Build a website with login." });
    assert.equal(res.ok, false);
    assert.match(res.error, /NEXT_PUBLIC_API_BASE_URL/);
  } finally {
    if (prev !== undefined) process.env.NEXT_PUBLIC_API_BASE_URL = prev;
  }
});

test("analyzeProjectRequest submits JSON and validates response contract", async () => {
  process.env.NEXT_PUBLIC_API_BASE_URL = "http://127.0.0.1:8000";
  const origFetch = globalThis.fetch;
  let capturedRequest = null;

  globalThis.fetch = async (url, init) => {
    capturedRequest = { url, init };
    return new Response(JSON.stringify(SAMPLE_ANALYSIS_RESPONSE), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  };

  try {
    const res = await analyzeProjectRequest({
      originalRequest: SAMPLE_ANALYSIS_RESPONSE.original_request,
      projectTitle: "Test Site",
    });
    assert.equal(res.ok, true);
    assert.equal(capturedRequest.url, "http://127.0.0.1:8000/api/v1/analysis");
    assert.equal(capturedRequest.init.method, "POST");
    assert.deepEqual(JSON.parse(capturedRequest.init.body), {
      original_request: SAMPLE_ANALYSIS_RESPONSE.original_request,
      project_title: "Test Site",
    });
    assert.equal(res.analysis.confirmed_requirements[0].source_excerpt, "with login");
  } finally {
    globalThis.fetch = origFetch;
  }
});

test("analyzeProjectRequest surfaces safe backend detail on HTTP error", async () => {
  process.env.NEXT_PUBLIC_API_BASE_URL = "http://127.0.0.1:8000";
  const origFetch = globalThis.fetch;
  globalThis.fetch = async () =>
    new Response(
      JSON.stringify({
        detail: "OPENAI_API_KEY is missing. Configure OPENAI_API_KEY and OPENAI_MODEL on the backend.",
      }),
      { status: 503, headers: { "content-type": "application/json" } }
    );

  try {
    const res = await analyzeProjectRequest({
      originalRequest: SAMPLE_ANALYSIS_RESPONSE.original_request,
    });
    assert.equal(res.ok, false);
    assert.equal(res.status, 503);
    assert.match(res.error, /OPENAI_API_KEY is missing/);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test("analyzeProjectRequest rejects malformed response shape", async () => {
  process.env.NEXT_PUBLIC_API_BASE_URL = "http://127.0.0.1:8000";
  const origFetch = globalThis.fetch;
  globalThis.fetch = async () =>
    new Response(JSON.stringify({ wrong: "shape" }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });

  try {
    const res = await analyzeProjectRequest({
      originalRequest: SAMPLE_ANALYSIS_RESPONSE.original_request,
    });
    assert.equal(res.ok, false);
    assert.match(res.error, /invalid analysis response structure/i);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test("checkBackendHealth verifies exact Phase 1 contract", async () => {
  process.env.NEXT_PUBLIC_API_BASE_URL = "http://127.0.0.1:8000";
  const origFetch = globalThis.fetch;
  globalThis.fetch = async () =>
    new Response(JSON.stringify({ status: "ok", service: "briefready-api" }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });

  try {
    const res = await checkBackendHealth();
    assert.equal(res.connected, true);
    assert.equal(res.service, "briefready-api");
  } finally {
    globalThis.fetch = origFetch;
  }
});

test("formatBriefAsMarkdown preserves To Be Confirmed and AI/User labels", () => {
  const md = formatBriefAsMarkdown({
    projectTitle: "Website Brief",
    rawRequest: SAMPLE_ANALYSIS_RESPONSE.original_request,
    isAiGenerated: true,
    isSamplePreview: false,
    metadata: SAMPLE_ANALYSIS_RESPONSE.metadata,
    briefDraft: {
      overview: "Summary text.",
      objectives: "",
      targetAudience: "",
      deadline: "",
      constraints: TBC,
      responsibilities: TBC,
      confirmedRequirements: [{ text: 'User login (excerpt: "with login")' }],
      scope: [],
      features: [{ text: "Login" }],
      contentRequirements: [],
      acceptanceCriteria: [],
      deliverables: [
        { text: "Login flow", completed: false, origin: "ai" },
        { text: "SEO audit", completed: true, origin: "user" },
      ],
      pendingClarifications: [{ text: "[Missing] Deadline" }],
    },
  });

  assert.match(md, /Generated with BriefReady AI \(openai \/ gpt-4o-mini/);
  assert.match(md, /## Target Audience\nTo Be Confirmed/);
  assert.match(md, /## Deadline\nTo Be Confirmed/);
  assert.match(md, /- \[ \] Login flow \[AI-Suggested\]/);
  assert.match(md, /- \[x\] SEO audit \[User\]/);
  assert.equal(slugifyFilename("Client Portal & Checkout!"), "client-portal-checkout.md");
});
