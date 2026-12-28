import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  analyzeProjectRequest,
  checkBackendHealth,
  getBackendHealthDetails,
  resetHealthCacheForTests,
} from "../lib/api.js";
import { isProtectedWorkspacePath, sanitizeRedirectPath } from "../lib/authRedirect.js";
import {
  buildBriefSnapshot,
  computeBriefCompleteness,
  formatBriefAsMarkdown,
  slugifyFilename,
  TBC,
} from "../lib/briefFormatter.js";
import {
  applyDraftOwner,
  isWorkspaceDraftEmpty,
  reconcileHydratedDraft,
} from "../lib/workspaceIsolation.js";
import {
  canEditProjectBrief,
  hydrateWorkspaceFromSavedProject,
} from "../lib/projectBriefEdit.js";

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
  resetHealthCacheForTests();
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
    resetHealthCacheForTests();
  }
});

test("checkBackendHealth deduplicates concurrent calls and retries transient cold-start 503", async () => {
  process.env.NEXT_PUBLIC_API_BASE_URL = "http://127.0.0.1:8000";
  resetHealthCacheForTests();
  const origFetch = globalThis.fetch;
  let calls = 0;
  let retried = false;

  globalThis.fetch = async () => {
    calls += 1;
    await new Promise((r) => setTimeout(r, 15));
    if (calls === 1) {
      return new Response(JSON.stringify({ detail: "Starting up" }), {
        status: 503,
        headers: { "content-type": "application/json" },
      });
    }
    return new Response(JSON.stringify({ status: "ok", service: "briefready-api" }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  };

  try {
    const c1 = new AbortController();
    const c2 = new AbortController();
    const [r1, r2] = await Promise.all([
      checkBackendHealth({ signal: c1.signal, retryDelayMs: 5, onRetry: () => { retried = true; } }),
      checkBackendHealth({ signal: c2.signal, retryDelayMs: 5 }),
    ]);
    assert.equal(r1.connected, true);
    assert.equal(r2.connected, true);
    assert.equal(retried, true);
    assert.equal(calls, 2); // 1 initial 503 + 1 shared retry (NOT 2x2=4 calls!)
  } finally {
    globalThis.fetch = origFetch;
    resetHealthCacheForTests();
  }
});

test("getBackendHealthDetails returns independent AI/Supabase status safely", async () => {
  process.env.NEXT_PUBLIC_API_BASE_URL = "http://127.0.0.1:8000";
  resetHealthCacheForTests();
  const origFetch = globalThis.fetch;

  globalThis.fetch = async () =>
    new Response(
      JSON.stringify({
        status: "ok",
        service: "briefready-api",
        ai: { configured: true, provider: "gemini" },
        supabase: { auth_configured: true, database_configured: true },
      }),
      { status: 200, headers: { "content-type": "application/json" } }
    );

  try {
    const res = await getBackendHealthDetails();
    assert.equal(res.ok, true);
    assert.deepEqual(res.ai, { configured: true, provider: "gemini" });
    assert.deepEqual(res.supabase, { authConfigured: true, databaseConfigured: true });

    // Offline gracefully returns ok: false without misreporting AI as unconfigured
    globalThis.fetch = async () => {
      throw new TypeError("Failed to fetch");
    };
    const offline = await getBackendHealthDetails({ force: true });
    assert.equal(offline.ok, false);
    assert.equal(offline.ai, null);
    assert.equal(offline.supabase, null);
  } finally {
    globalThis.fetch = origFetch;
    resetHealthCacheForTests();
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
  assert.match(md, /## Timeline & Deadline\nTo Be Confirmed/);
  assert.match(md, /- \[ \] Login flow \[AI-Suggested\]/);
  assert.match(md, /- \[x\] SEO audit \[User\]/);
  assert.equal(slugifyFilename("Client Portal & Checkout!"), "client-portal-checkout.md");
});

test("sanitizeRedirectPath blocks open redirects and keeps safe relative paths", () => {
  assert.equal(sanitizeRedirectPath("/dashboard"), "/dashboard");
  assert.equal(sanitizeRedirectPath("/brief?tab=edit#scope"), "/brief?tab=edit#scope");
  assert.equal(sanitizeRedirectPath("https://evil.example/phish"), "/dashboard");
  assert.equal(sanitizeRedirectPath("//evil.example/phish"), "/dashboard");
  assert.equal(sanitizeRedirectPath("/\\evil.example"), "/dashboard");
  assert.equal(sanitizeRedirectPath("javascript:alert(1)"), "/dashboard");
  assert.equal(sanitizeRedirectPath("/ok\r\nSet-Cookie: bad=1"), "/dashboard");
  assert.equal(sanitizeRedirectPath(""), "/dashboard");
  assert.equal(sanitizeRedirectPath(null, "/create"), "/create");
});

test("isProtectedWorkspacePath matches only workspace and portal routes", () => {
  assert.equal(isProtectedWorkspacePath("/dashboard"), true);
  assert.equal(isProtectedWorkspacePath("/create"), true);
  assert.equal(isProtectedWorkspacePath("/analysis"), true);
  assert.equal(isProtectedWorkspacePath("/brief"), true);
  assert.equal(isProtectedWorkspacePath("/onboarding"), true);
  assert.equal(isProtectedWorkspacePath("/client/profile"), true);
  assert.equal(isProtectedWorkspacePath("/client/projects"), true);
  assert.equal(isProtectedWorkspacePath("/freelancer/profile"), true);
  assert.equal(isProtectedWorkspacePath("/freelancer/certificates"), true);
  assert.equal(isProtectedWorkspacePath("/freelancers"), true);
  assert.equal(isProtectedWorkspacePath("/freelancers/12345"), true);
  assert.equal(isProtectedWorkspacePath("/"), false);
  assert.equal(isProtectedWorkspacePath("/login"), false);
  assert.equal(isProtectedWorkspacePath("/auth/callback"), false);
});

test("analyzeProjectRequest attaches Bearer token and handles 401 safely", async () => {
  process.env.NEXT_PUBLIC_API_BASE_URL = "http://127.0.0.1:8000";
  const origFetch = globalThis.fetch;
  let capturedAuth = null;

  globalThis.fetch = async (_url, init) => {
    capturedAuth = init.headers.Authorization;
    return new Response(JSON.stringify({ detail: "Invalid or expired token." }), {
      status: 401,
      headers: { "content-type": "application/json" },
    });
  };

  try {
    const res = await analyzeProjectRequest({
      originalRequest: SAMPLE_ANALYSIS_RESPONSE.original_request,
      accessToken: "dummy-jwt-token",
    });
    assert.equal(capturedAuth, "Bearer dummy-jwt-token");
    assert.equal(res.ok, false);
    assert.equal(res.status, 401);
    assert.match(res.error, /token/i);
  } finally {
    globalThis.fetch = origFetch;
  }
});

function makeEmptyBrief() {
  return {
    overview: "",
    objectives: TBC,
    targetAudience: TBC,
    deadline: TBC,
    constraints: TBC,
    responsibilities: TBC,
    scope: [],
    features: [],
    contentRequirements: [],
    acceptanceCriteria: [],
    confirmedRequirements: [],
    deliverables: [],
    pendingClarifications: [],
    isSampleLoaded: false,
    isAiGenerated: false,
  };
}

function makeEmptyState() {
  return {
    draftOwnerUserId: null,
    projectTitle: "",
    rawRequest: "",
    submittedAt: null,
    analysisMode: "live",
    analysisResult: null,
    aiQuestions: [],
    customQuestions: [],
    briefDraft: makeEmptyBrief(),
  };
}

test("reconcileHydratedDraft blocks User A draft when User B resolved before hydration", () => {
  const userADraft = {
    ...makeEmptyState(),
    draftOwnerUserId: "user-a",
    projectTitle: "Secret Client A Brief",
    rawRequest: "Build private portal for Client A.",
  };

  const result = reconcileHydratedDraft({
    parsedDraft: userADraft,
    activeOwner: "user-b",
    createInitialState: makeEmptyState,
    createEmptyBriefDraft: makeEmptyBrief,
  });

  assert.equal(result.shouldClearStorage, true);
  assert.equal(result.nextState.draftOwnerUserId, "user-b");
  assert.equal(result.nextState.rawRequest, "");
  assert.equal(result.nextState.projectTitle, "");
});

test("reconcileHydratedDraft discards stored draft when signed out and preserves same-user draft", () => {
  const userADraft = {
    ...makeEmptyState(),
    draftOwnerUserId: "user-a",
    rawRequest: "Legitimate draft belonging to User A.",
  };

  const signedOut = reconcileHydratedDraft({
    parsedDraft: userADraft,
    activeOwner: null,
    createInitialState: makeEmptyState,
    createEmptyBriefDraft: makeEmptyBrief,
  });
  assert.equal(signedOut.shouldClearStorage, true);
  assert.equal(signedOut.nextState.rawRequest, "");

  const sameUser = reconcileHydratedDraft({
    parsedDraft: userADraft,
    activeOwner: "user-a",
    createInitialState: makeEmptyState,
    createEmptyBriefDraft: makeEmptyBrief,
  });
  assert.equal(sameUser.shouldClearStorage, false);
  assert.equal(sameUser.nextState.draftOwnerUserId, "user-a");
  assert.equal(sameUser.nextState.rawRequest, "Legitimate draft belonging to User A.");
});

test("applyDraftOwner wipes draft on user switch and isWorkspaceDraftEmpty skips blank persist", () => {
  const userAState = {
    ...makeEmptyState(),
    draftOwnerUserId: "user-a",
    rawRequest: "User A draft content.",
  };

  assert.equal(isWorkspaceDraftEmpty(makeEmptyState()), true);
  assert.equal(isWorkspaceDraftEmpty(userAState), false);

  const switched = applyDraftOwner(userAState, "user-b", makeEmptyState);
  assert.equal(switched.shouldClearStorage, true);
  assert.equal(switched.nextState.draftOwnerUserId, "user-b");
  assert.equal(isWorkspaceDraftEmpty(switched.nextState), true);

  const kept = applyDraftOwner(userAState, "user-a", makeEmptyState);
  assert.equal(kept.shouldClearStorage, false);
  assert.equal(kept.nextState.rawRequest, "User A draft content.");
});

test("ProjectInputForm checks access token before submitting and uses session_expired", () => {
  const formSrc = readFileSync(
    new URL("../components/project/ProjectInputForm.js", import.meta.url),
    "utf8"
  );
  const loginSrc = readFileSync(new URL("../components/auth/StandardLoginView.js", import.meta.url), "utf8");

  const tokenIdx = formSrc.indexOf("getAccessToken()");
  const submitIdx = formSrc.indexOf("submitProjectRequest(");
  assert.ok(tokenIdx > 0 && submitIdx > tokenIdx, "getAccessToken must run before submitProjectRequest");
  assert.match(formSrc, /error=session_expired/);
  assert.doesNotMatch(formSrc, /error=auth_link_expired/);

  // Sequential New Project requirements: mandatory title, no optional label, no telemetry panel,
  // no Example Request button, no textarea placeholder, exact 01/02/03/05 sequential flow,
  // no literal "To Be Confirmed" input defaults, and optional technical fields marked for Freelancer.
  assert.match(formSrc, /id="project-title"[\s\S]*?required/);
  assert.doesNotMatch(formSrc, /Project Title[\s\S]{0,60}\(optional\)/i);
  assert.doesNotMatch(formSrc, /Classification Telemetry/i);
  assert.doesNotMatch(formSrc, /Example request/i);
  assert.doesNotMatch(formSrc, /id="client-request"[\s\S]{0,400}placeholder=/);
  assert.match(formSrc, /01 — PROJECT INFORMATION/);
  assert.match(formSrc, /02 — REVIEW AND EDIT/);
  assert.match(formSrc, /03 — STRUCTURED PROJECT BRIEF/);
  assert.match(formSrc, /05 — SAVE, APPROVE & PUBLISH/);
  assert.match(formSrc, /CONTINUE TO REVIEW/);
  assert.match(formSrc, /CONFIRM REVIEW &amp; CONTINUE/);
  assert.match(formSrc, /GET AI SUGGESTION/);
  assert.match(formSrc, /OPTIONAL — CAN BE PROPOSED BY FREELANCER/);
  assert.match(formSrc, /unlockedStep >= 2/);
  assert.match(formSrc, /unlockedStep >= 3/);
  assert.match(formSrc, /unlockedStep >= 5/);
  assert.doesNotMatch(formSrc, /— AI REQUIREMENT ANALYSIS/);

  assert.match(loginSrc, /session_expired:\s*"Your session has expired/);
  assert.match(loginSrc, /auth_link_expired:\s*"That confirmation or reset link/);
});

test("strict client-freelancer role separation guards brief routes and hides AI nav from freelancers", () => {
  const shellSrc = readFileSync(
    new URL("../components/layout/WorkspaceShell.js", import.meta.url),
    "utf8"
  );
  const createSrc = readFileSync(new URL("../app/create/page.js", import.meta.url), "utf8");
  const briefStudioSrc = readFileSync(new URL("../app/brief-studio/page.js", import.meta.url), "utf8");
  const analysisSrc = readFileSync(new URL("../app/analysis/page.js", import.meta.url), "utf8");
  const briefSrc = readFileSync(new URL("../app/brief/page.js", import.meta.url), "utf8");
  const clientProjectsSrc = readFileSync(new URL("../app/client/projects/page.js", import.meta.url), "utf8");
  const freeProjectsSrc = readFileSync(new URL("../app/freelancer/projects/page.js", import.meta.url), "utf8");

  // WorkspaceShell renders BriefReady AI sidebar group ONLY when accountRole === "client"
  // with a single New Project entry point and NO top-right "New Brief" button.
  assert.match(shellSrc, /accountRole === "client" && \(\s*<>\s*<span className="sidebar-nav__label">BriefReady AI<\/span>/);
  assert.doesNotMatch(shellSrc, /New Brief/);
  assert.match(shellSrc, /href:\s*"\/create"/);
  assert.match(shellSrc, /label:\s*"New Project"/);
  assert.doesNotMatch(shellSrc, /label:\s*"Brief Studio"|label:\s*"New Request"/);
  assert.match(shellSrc, /href:\s*"\/freelancer\/projects"/);

  // Client-only AI & project pages enforce RoleGuard requiredRole="client"
  for (const src of [createSrc, clientProjectsSrc]) {
    assert.match(src, /<RoleGuard requiredRole="client">/);
  }
  // Legacy /brief-studio, /analysis, and /brief routes redirect to canonical /create (New Project)
  assert.match(briefStudioSrc, /redirect\("\/create"\)/);
  assert.match(analysisSrc, /redirect\("\/create"\)/);
  assert.match(briefSrc, /redirect\("\/create"\)/);
  assert.equal(isProtectedWorkspacePath("/create"), true);
  assert.equal(isProtectedWorkspacePath("/brief-studio"), true);
  assert.equal(isProtectedWorkspacePath("/analysis"), true);
  assert.equal(isProtectedWorkspacePath("/brief"), true);

  // Freelancer projects page enforces RoleGuard requiredRole="freelancer" and contains NO brief-generation routes
  assert.match(freeProjectsSrc, /<RoleGuard requiredRole="freelancer">/);
  assert.doesNotMatch(freeProjectsSrc, /href="\/create"|href="\/analysis"|href="\/brief"|href="\/brief-studio"|analyzeProjectRequest/);
  assert.equal(isProtectedWorkspacePath("/freelancer/projects"), true);

  // All active client & freelancer portal routes are protected and strictly role-guarded
  const clientNewRoutes = ["estimator", "recommendations", "deliverables", "messages", "notifications", "meetings", "history", "reviews"];
  for (const r of clientNewRoutes) {
    const src = readFileSync(new URL(`../app/client/${r}/page.js`, import.meta.url), "utf8");
    assert.match(src, /<RoleGuard requiredRole="client">/);
    assert.equal(isProtectedWorkspacePath(`/client/${r}`), true);
  }
  // Legacy /freelancer/matches redirects to consolidated /freelancer/projects (Smart Matches removed)
  const freeMatchesSrc = readFileSync(new URL("../app/freelancer/matches/page.js", import.meta.url), "utf8");
  assert.match(freeMatchesSrc, /redirect\("\/freelancer\/projects"\)/);

  // Active Projects embeds filtering, save toggle, and direct accept flow
  assert.match(freeProjectsSrc, /getSmartProjectMatches/);
  assert.match(freeProjectsSrc, /saveOpportunity/);
  assert.match(freeProjectsSrc, /acceptOpenOpportunity/);
  assert.doesNotMatch(freeProjectsSrc, /\/freelancer\/matches/);

  assert.doesNotMatch(shellSrc, /href:\s*"\/freelancer\/matches"|label:\s*"Smart Matches"/);
  assert.doesNotMatch(shellSrc, /href:\s*"\/freelancer\/certificates"|label:\s*"Certificates"/);
  const freeProfSrc = readFileSync(new URL("../app/freelancer/profile/page.js", import.meta.url), "utf8");
  assert.doesNotMatch(freeProfSrc, /Certificate Verification|Manage Certificates|\/freelancer\/certificates/);
  const freeDashSrc = readFileSync(new URL("../app/freelancer/dashboard/page.js", import.meta.url), "utf8");
  assert.doesNotMatch(freeDashSrc, /Certificate Verification|Manage Certificates|\/freelancer\/certificates/);

  const freeNewRoutes = ["assistant", "planner", "portfolio", "performance", "messages", "notifications", "meetings", "history", "reviews"];
  for (const r of freeNewRoutes) {
    const src = readFileSync(new URL(`../app/freelancer/${r}/page.js`, import.meta.url), "utf8");
    assert.match(src, /<RoleGuard requiredRole="freelancer">/);
    assert.doesNotMatch(src, /href="\/create"|href="\/analysis"|href="\/brief"|href="\/brief-studio"|analyzeProjectRequest/);
    assert.equal(isProtectedWorkspacePath(`/freelancer/${r}`), true);
  }
});

test("unified Brief Studio completeness, snapshot, and markdown formatting", () => {
  const baseDraft = {
    overview: "Redesign customer portal.",
    objectives: "",
    targetAudience: "",
    deadline: "2027-01-15",
    budget: "",
    features: [{ id: "f1", text: "Dashboard" }],
    scope: [],
    technicalRequirements: [],
    deliverables: [{ id: "d1", text: "Responsive UI", completed: false }],
    acceptanceCriteria: [],
  };
  const completeness = computeBriefCompleteness({
    projectTitle: "Portal Redesign",
    briefDraft: baseDraft,
    confirmedCount: 1,
  });
  assert.equal(completeness.doneCount, 5);
  assert.equal(completeness.totalCount, 8);
  assert.equal(completeness.corePercent, 56);
  assert.equal(completeness.optionalPercent, 0);
  assert.equal(completeness.optionalDoneCount, 0);
  assert.equal(completeness.optionalTotalCount, 9);
  assert.equal(completeness.percent, 56);
  assert.ok(completeness.unresolvedFields.some((f) => f.key === "objectives"));
  // Optional technical fields NEVER appear in core unresolvedFields blocking readiness.
  assert.ok(!completeness.unresolvedFields.some((f) => f.key === "technical"));
  assert.ok(!completeness.unresolvedFields.some((f) => f.key === "acceptance"));

  // Optional details affect ONLY 10% of overall score.
  const fullOptionalDraft = {
    ...baseDraft,
    functionalRequirements: [{ id: "fr1", text: "Auth" }],
    dependencies: [{ id: "dep1", text: "Brand kit" }],
    technicalRequirements: [{ id: "tr1", text: "Next.js" }],
    technicalConstraints: [{ id: "tc1", text: "WCAG AA" }],
    implementationApproach: "Modular monolith",
    acceptanceCriteria: [{ id: "ac1", text: "Fast load" }],
    testingRequirements: [{ id: "tst1", text: "E2E" }],
    integrationRequirements: [{ id: "int1", text: "REST API" }],
    specialRequirements: [{ id: "sr1", text: "Audit logs" }],
  };
  const withAllOptional = computeBriefCompleteness({
    projectTitle: "Portal Redesign",
    briefDraft: fullOptionalDraft,
    confirmedCount: 1,
  });
  assert.equal(withAllOptional.optionalDoneCount, 9);
  assert.equal(withAllOptional.optionalPercent, 10);
  assert.equal(withAllOptional.percent - completeness.percent, 10);

  // Full core (8/8) with 0/9 optional = 90%; with 9/9 optional = 100%.
  const fullCoreDraft = {
    ...baseDraft,
    objectives: "Launch portal",
    targetAudience: "Customers",
    scope: [{ id: "sc1", text: "Web app" }],
  };
  const coreOnly = computeBriefCompleteness({ projectTitle: "Portal Redesign", briefDraft: fullCoreDraft, confirmedCount: 1 });
  assert.equal(coreOnly.percent, 90);
  assert.equal(coreOnly.optionalPercent, 0);
  const coreAndOptional = computeBriefCompleteness({
    projectTitle: "Portal Redesign",
    briefDraft: { ...fullCoreDraft, ...fullOptionalDraft, objectives: "Launch portal", targetAudience: "Customers", scope: [{ id: "sc1", text: "Web app" }] },
    confirmedCount: 1,
  });
  assert.equal(coreAndOptional.percent, 100);
  assert.equal(coreAndOptional.optionalPercent, 10);

  // ProjectInputForm toggle view for Optional Details + default-open Project's Brief preview.
  const formSrc = readFileSync(new URL("../components/project/ProjectInputForm.js", import.meta.url), "utf8");
  assert.match(formSrc, /Show Optional Details/);
  assert.match(formSrc, /Hide Optional Details/);
  assert.match(formSrc, /id="optional-details-panel"/);
  assert.match(formSrc, /<details className="bs-source-details" open>/);
  assert.match(formSrc, /Project&apos;s Brief/);
  assert.doesNotMatch(formSrc, /Preview Generated Markdown Output/);

  const md = formatBriefAsMarkdown({
    projectTitle: "Portal Redesign",
    rawRequest: "Build a portal with dashboard.",
    briefDraft: {
      overview: "Redesign customer portal.",
      objectives: "",
      targetAudience: "",
      deadline: "2027-01-15",
      budget: "$5,000",
      constraints: "",
      responsibilities: "",
      scope: [],
      features: [{ id: "f1", text: "Dashboard" }],
      functionalRequirements: [],
      technicalRequirements: [{ id: "t1", text: "Next.js App Router" }],
      technicalConstraints: [],
      implementationApproach: "",
      contentRequirements: [],
      acceptanceCriteria: [],
      testingRequirements: [],
      integrationRequirements: [],
      specialRequirements: [],
      dependencies: [{ id: "dep1", text: "Brand kit from client" }],
      confirmedRequirements: [],
      deliverables: [],
      pendingClarifications: [],
    },
    isSamplePreview: false,
    isAiGenerated: false,
  });
  assert.match(md, /## Budget\n\$5,000/);
  assert.match(md, /## Technical Requirements\n- Next\.js App Router/);
  assert.match(md, /## Dependencies\n- Brand kit from client/);

  const snapshot = buildBriefSnapshot({
    projectTitle: "Portal Redesign",
    rawRequest: "Build a portal with dashboard.",
    analysisResult: null,
    briefDraft: {
      overview: "Redesign customer portal.",
      objectives: TBC,
      budget: "$5,000",
      technicalRequirements: [{ id: "t1", text: "Next.js App Router" }],
      dependencies: [{ id: "dep1", text: "Brand kit" }],
      deliverables: [{ id: "d1", text: "Responsive UI", completed: false, origin: "user" }],
    },
  });
  assert.equal(snapshot.source, "client_studio");
  assert.equal(snapshot.project_brief.budget, "$5,000");
  assert.deepEqual(snapshot.project_brief.technical_requirements, ["Next.js App Router"]);
  assert.deepEqual(snapshot.project_brief.dependencies, ["Brand kit"]);
});

test("Round 3 admin console protection, role separation, and execution removal", () => {
  assert.equal(isProtectedWorkspacePath("/admin"), true);

  const roleGuard = readFileSync(new URL("../components/auth/RoleGuard.js", import.meta.url), "utf8");
  assert.match(roleGuard, /requiredRole === "admin"/);
  assert.match(roleGuard, /Admin roles cannot be self-assigned/i);

  const workspaceShell = readFileSync(new URL("../components/layout/WorkspaceShell.js", import.meta.url), "utf8");
  assert.doesNotMatch(workspaceShell, /\/client\/execution|\/freelancer\/execution|Execution Plans|Execution Tasks/);
  assert.match(workspaceShell, /accountRole === "admin"/);

  const round3Api = readFileSync(new URL("../lib/round3Api.js", import.meta.url), "utf8");
  assert.doesNotMatch(round3Api, /\/api\/v1\/execution\//);

  const adminPage = readFileSync(new URL("../app/admin/page.js", import.meta.url), "utf8");
  assert.match(adminPage, /<RoleGuard requiredRole="admin">/);

  const roleLogin = readFileSync(new URL("../components/auth/RoleLoginForm.js", import.meta.url), "utf8");
  assert.match(roleLogin, /next=\{`\/onboarding\?intent=\$\{expectedRole\}`\}/);
});

test("canEditProjectBrief allows edits only before a freelancer is invited or assigned", () => {
  assert.equal(canEditProjectBrief({ status: "DRAFT" }, []), true);
  assert.equal(canEditProjectBrief({ status: "OPEN" }, []), true);
  assert.equal(canEditProjectBrief({ status: "IN_SELECTION" }, [{ selection_status: "SHORTLISTED", workflow_status: "" }]), true);
  assert.equal(canEditProjectBrief({ status: "OPEN" }, [{ selection_status: "DECLINED", workflow_status: "DECLINED" }]), true);

  assert.equal(canEditProjectBrief({ status: "OPEN" }, [{ selection_status: "SHORTLISTED", workflow_status: "INVITED" }]), false);
  assert.equal(canEditProjectBrief({ status: "OPEN" }, [{ selection_status: "SELECTED", workflow_status: "" }]), false);
  assert.equal(canEditProjectBrief({ status: "OPEN" }, [{ selection_status: "ACCEPTED", workflow_status: "ACCEPTED" }]), false);
  assert.equal(canEditProjectBrief({ status: "ASSIGNED" }, []), false);
  assert.equal(canEditProjectBrief({ status: "WORK_IN_PROGRESS" }, []), false);
  assert.equal(canEditProjectBrief({ status: "COMPLETED" }, []), false);
  assert.equal(canEditProjectBrief({ status: "ARCHIVED" }, []), false);
});

test("hydrateWorkspaceFromSavedProject restores brief draft and strips TBC placeholders", () => {
  const createEmptyBriefDraft = () => ({
    overview: "",
    objectives: "",
    targetAudience: "",
    scope: [],
    features: [],
    functionalRequirements: [],
    contentRequirements: [],
    deliverables: [],
    budget: "",
    deadline: "",
    dependencies: [],
    technicalRequirements: [],
    technicalConstraints: [],
    implementationApproach: "",
    acceptanceCriteria: [],
    testingRequirements: [],
    integrationRequirements: [],
    specialRequirements: [],
    constraints: "",
    responsibilities: "",
    confirmedRequirements: [],
    pendingClarifications: [],
    isSampleLoaded: false,
    isAiGenerated: false,
  });
  const createInitialState = () => ({
    draftOwnerUserId: null,
    linkedProjectId: null,
    projectTitle: "",
    rawRequest: "",
    submittedAt: null,
    analysisMode: "live",
    analysisResult: null,
    aiQuestions: [],
    customQuestions: [],
    unlockedStep: 1,
    reviewConfirmed: false,
    briefReviewed: false,
    reviewItems: { confirmed: [], unclear: [], missing: [] },
    briefDraft: createEmptyBriefDraft(),
  });

  const savedProject = {
    id: "proj-123",
    client_user_id: "user-abc",
    title: "Neighborhood Library App",
    description: "Build a library app with search.",
    deadline: null,
    budget_note: "",
    status: "DRAFT",
    brief_snapshot: {
      source: "briefready_ai",
      project_title: "Neighborhood Library App",
      project_summary: "Library web portal",
      original_request: "Build a library app with search.",
      confirmed_requirements: [{ requirement: "Book search", source_excerpt: "search" }],
      unclear_requirements: [{ requirement: "Launch date", issue: "Not stated", client_response: "Next month" }],
      missing_requirements: [{ requirement: "Budget", reason: "Missing" }],
      deliverables: [{ title: "Search UI", status: "pending", origin: "ai" }],
      project_brief: {
        overview: "Library web portal",
        objective: "To Be Confirmed",
        target_audience: "Local readers",
        scope: ["Web app"],
        features: ["Book search"],
        deadline: "To Be Confirmed",
        budget: "To Be Confirmed",
      },
    },
  };

  const next = hydrateWorkspaceFromSavedProject(savedProject, {
    createInitialState,
    createEmptyBriefDraft,
  });

  assert.equal(next.linkedProjectId, "proj-123");
  assert.equal(next.projectTitle, "Neighborhood Library App");
  assert.equal(next.unlockedStep, 5);
  assert.equal(next.briefDraft.overview, "Library web portal");
  assert.equal(next.briefDraft.objectives, "");
  assert.equal(next.briefDraft.deadline, "");
  assert.equal(next.briefDraft.budget, "");
  assert.equal(next.briefDraft.targetAudience, "Local readers");
  assert.deepEqual(next.briefDraft.scope.map((x) => x.text), ["Web app"]);
  assert.equal(next.briefDraft.deliverables[0].text, "Search UI");
  assert.equal(next.reviewItems.confirmed[0].requirement, "Book search");
  assert.equal(next.reviewItems.unclear[0].editableValue, "Next month");
  assert.equal(next.analysisResult.confirmed_requirements.length, 1);

  const clientProjectsPage = readFileSync(new URL("../app/client/projects/page.js", import.meta.url), "utf8");
  assert.match(clientProjectsPage, /canEditProjectBrief/);
  assert.match(clientProjectsPage, /Edit Project Brief/);
  assert.match(clientProjectsPage, /\/create\?projectId=/);

  const clientDashPage = readFileSync(new URL("../app/client/dashboard/page.js", import.meta.url), "utf8");
  assert.match(clientDashPage, /canEditProjectBrief/);
  assert.match(clientDashPage, /\/create\?projectId=\$\{encodeURIComponent\(p\.id\)\}/);
  assert.match(clientDashPage, /<ProjectHealthCard role="client" projects=\{projects\} selections=\{selections\} \/>/);

  const healthCardSrc = readFileSync(new URL("../components/collaboration/ProjectHealthCard.js", import.meta.url), "utf8");
  assert.match(healthCardSrc, /role === "client" && canEditProjectBrief/);
  assert.match(healthCardSrc, /Edit Project/);
  assert.match(healthCardSrc, /\/create\?projectId=\$\{encodeURIComponent\(p\.project_id\)\}/);
});

test("MessagesHub separates accepted project channels, shows shared files and partner names, and keeps empty state", () => {
  const hubSrc = readFileSync(new URL("../components/collaboration/MessagesHub.js", import.meta.url), "utf8");
  assert.match(hubSrc, /Accepted Projects \(/);
  assert.match(hubSrc, /Invited \/ Other \(/);
  assert.match(hubSrc, /Shared Files for This Project \(/);
  assert.match(hubSrc, /counterparty_name/);
  assert.match(hubSrc, /attachment_count/);
  assert.match(hubSrc, /reqSeqRef\.current/);
  assert.match(hubSrc, /No active conversations yet/);
});

test("MeetingsManager allows both sent clients and accepted freelancers to propose meetings and send reminders", () => {
  const mtgSrc = readFileSync(new URL("../components/collaboration/MeetingsManager.js", import.meta.url), "utf8");
  assert.match(mtgSrc, /sendMeetingReminder/);
  assert.match(mtgSrc, /Send Reminder/);
  assert.match(mtgSrc, /workflow_status !== "DECLINED"/);
  assert.match(mtgSrc, /Proposed by/);
  assert.match(mtgSrc, /MEETING_TEMPLATES/);
  assert.match(mtgSrc, /buildGoogleCalendarUrl/);
  assert.match(mtgSrc, /Add to Google Calendar/);
  assert.match(mtgSrc, /Copy Invite/);
  assert.match(mtgSrc, /Propose New Date & Time/);
  assert.match(mtgSrc, /conflictMeeting/);
  assert.doesNotMatch(mtgSrc, /GOOGLE_CALENDAR_CLIENT_ID/);

  const revSrc = readFileSync(new URL("../components/collaboration/ReviewsManager.js", import.meta.url), "utf8");
  assert.match(revSrc, /category_ratings/);
  assert.match(revSrc, /Rating Distribution/);
  assert.match(revSrc, /StarPicker/);
  assert.match(revSrc, /Already Reviewed/);

  const calSrc = readFileSync(new URL("../../backend/app/api/routes/calendar.py", import.meta.url), "utf8");
  assert.doesNotMatch(calSrc, /Configure GOOGLE_CALENDAR_CLIENT_ID/);
});

test("publishing a project clears /create workspace and links back to My Projects", () => {
  const formSrc = readFileSync(new URL("../components/project/ProjectInputForm.js", import.meta.url), "utf8");
  const providerSrc = readFileSync(new URL("../components/providers/WorkspaceProvider.js", import.meta.url), "utf8");

  assert.match(formSrc, /if \(publishOpen\) \{[\s\S]*clearProjectRequest\(\);[\s\S]*window\.history\.replaceState\(null, "", "\/create"\)/);
  assert.match(formSrc, /setPublishedNotice\(\{ id: publishedId, title: publishedTitle \}\)/);
  assert.match(formSrc, /href="\/client\/projects"[\s\S]*My Projects/);
  assert.match(providerSrc, /const clearProjectRequest = useCallback\(\(\) => \{[\s\S]*customQuestions: \[\],[\s\S]*unlockedStep: 1,/);
});
