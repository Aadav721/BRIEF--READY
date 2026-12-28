import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("Freelancer & Client team routes enforce RoleGuard and strict privacy separation", () => {
  const freePage = readFileSync(new URL("../app/freelancer/teams/page.js", import.meta.url), "utf8");
  const clientPage = readFileSync(new URL("../app/client/teams/page.js", import.meta.url), "utf8");
  const shell = readFileSync(new URL("../components/layout/WorkspaceShell.js", import.meta.url), "utf8");
  const freeHub = readFileSync(new URL("../components/teams/FreelancerTeamsHub.js", import.meta.url), "utf8");
  const clientHub = readFileSync(new URL("../components/teams/ClientTeamsHub.js", import.meta.url), "utf8");
  const freelancersPage = readFileSync(new URL("../app/freelancers/page.js", import.meta.url), "utf8");
  const teamsApi = readFileSync(new URL("../lib/teamsApi.js", import.meta.url), "utf8");

  assert.match(freePage, /<RoleGuard requiredRole="freelancer">/);
  assert.match(clientPage, /<RoleGuard requiredRole="client">/);
  assert.match(shell, /href:\s*"\/client\/teams",\s*label:\s*"Find Teams"/);
  assert.match(shell, /href:\s*"\/freelancer\/teams",\s*label:\s*"My Teams"/);

  // Individual vs Team hiring choice
  assert.match(freelancersPage, /Find an Individual Freelancer|Individual Freelancers/);
  assert.match(freelancersPage, /\/client\/teams/);
  assert.match(clientHub, /Find an Individual Freelancer/);
  assert.match(clientHub, /Find a Freelancer Team/);

  // Collective disclaimer (not legally incorporated companies)
  assert.match(freeHub, /not legally incorporated companies/i);
  assert.match(clientHub, /freelancer collectives/i);

  // Client hub NEVER calls internal chat, internal attachments, internal tasks, or audit APIs
  assert.doesNotMatch(clientHub, /listInternalTeamMessages|sendInternalTeamMessage|listInternalTeamAttachments|uploadInternalTeamAttachment|listTeamTasks|createTeamTask|internal-messages/);
  assert.match(clientHub, /never|strictly private/i);

  // Freelancer hub wires Realtime internal chat, leadership transfer, member consent, and safe archival
  assert.match(freeHub, /team_internal_messages/);
  assert.match(freeHub, /respondTeamInvitation/);
  assert.match(freeHub, /requestLeadershipTransfer/);
  assert.match(freeHub, /respondLeadershipTransfer/);
  assert.match(freeHub, /archiveOrDeleteTeam/);
  assert.match(freeHub, /respondTeamParticipation/);
  assert.match(freeHub, /confirmTeamRoster/);
  assert.match(freeHub, /submitTeamDeliverable/);

  // API client covers all key endpoints
  assert.match(teamsApi, /\/api\/v1\/teams\/directory/);
  assert.match(teamsApi, /\/internal-messages/);
  assert.match(teamsApi, /\/client-messages/);
  assert.match(teamsApi, /\/leadership-transfer/);
  assert.match(teamsApi, /\/participate/);
});
