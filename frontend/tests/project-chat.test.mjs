import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  canOpenProjectChat,
  canOpenTeamClientChat,
  findActiveSelectionForProject,
  findActiveTeamAssignmentForProject,
  getChatButtonLabel,
  getParticipantInitials,
  isVisibleNotification,
  sanitizeNotificationLink,
} from "../lib/projectChat.js";

test("project-specific chat activates only after acceptance and stays accessible when completed", () => {
  for (const blocked of [null, undefined, {}, { workflow_status: "INVITED" }, { workflow_status: "DECLINED" }, { workflow_status: "CANCELLED" }]) {
    assert.equal(canOpenProjectChat(blocked), false);
  }
  for (const active of ["ACCEPTED", "WORK_IN_PROGRESS", "SUBMITTED_FOR_REVIEW", "REVISION_REQUESTED", "COMPLETED"]) {
    assert.equal(canOpenProjectChat({ workflow_status: active }), true);
  }

  for (const blocked of [null, undefined, { workflow_status: "OFFERED" }, { workflow_status: "ROSTER_PENDING" }, { workflow_status: "DECLINED" }, { workflow_status: "CANCELLED" }]) {
    assert.equal(canOpenTeamClientChat(blocked), false);
  }
  for (const active of ["CONFIRMED", "WORK_IN_PROGRESS", "SUBMITTED_FOR_REVIEW", "REVISION_REQUESTED", "COMPLETED"]) {
    assert.equal(canOpenTeamClientChat({ workflow_status: active }), true);
  }

  const selections = [
    { id: "s1", project_id: "p1", workflow_status: "INVITED" },
    { id: "s2", project_id: "p1", workflow_status: "ACCEPTED" },
    { id: "s3", project_id: "p2", workflow_status: "DECLINED" },
  ];
  assert.equal(findActiveSelectionForProject("p1", selections)?.id, "s2");
  assert.equal(findActiveSelectionForProject("p2", selections), null);

  const teamAssigns = [
    { id: "t1", project_id: "p3", workflow_status: "OFFERED" },
    { id: "t2", project_id: "p4", workflow_status: "CONFIRMED" },
  ];
  assert.equal(findActiveTeamAssignmentForProject("p3", teamAssigns), null);
  assert.equal(findActiveTeamAssignmentForProject("p4", teamAssigns)?.id, "t2");

  assert.equal(getChatButtonLabel({ role: "client" }), "Chat with Freelancer");
  assert.equal(getChatButtonLabel({ role: "client", isTeam: true }), "Chat with Team");
  assert.equal(getChatButtonLabel({ role: "freelancer" }), "Chat");
  assert.equal(getParticipantInitials("Maya Rao"), "MR");
  assert.equal(getParticipantInitials("Aadav"), "AA");
  assert.equal(getParticipantInitials(""), "BR");
});

test("notification links block open redirects and filter removed categories", () => {
  assert.equal(sanitizeNotificationLink("/client/projects?chat=abc"), "/client/projects?chat=abc");
  assert.equal(sanitizeNotificationLink("/freelancer/teams"), "/freelancer/teams");
  assert.equal(sanitizeNotificationLink("//evil.example/steal"), null);
  assert.equal(sanitizeNotificationLink("https://evil.example"), null);
  assert.equal(sanitizeNotificationLink("javascript:alert(1)"), null);
  assert.equal(sanitizeNotificationLink("/ok\\bad"), null);

  assert.equal(isVisibleNotification({ category: "TEAM", title: "Invite", link_path: "/freelancer/teams" }), true);
  assert.equal(isVisibleNotification({ category: "MESSAGE", title: "New message", link_path: "/client/projects" }), true);
  assert.equal(isVisibleNotification({ category: "MILESTONE", title: "Old milestone", link_path: "/client/milestones" }), false);
  assert.equal(isVisibleNotification({ category: "SYSTEM", title: "Dispute opened", link_path: "/client/disputes" }), false);
});

test("client and freelancer projects use ProjectChatDrawer and remove global sidebar items", () => {
  const shell = readFileSync(new URL("../components/layout/WorkspaceShell.js", import.meta.url), "utf8");
  const clientProj = readFileSync(new URL("../app/client/projects/page.js", import.meta.url), "utf8");
  const freeProj = readFileSync(new URL("../app/freelancer/projects/page.js", import.meta.url), "utf8");
  const drawer = readFileSync(new URL("../components/project/ProjectChatDrawer.js", import.meta.url), "utf8");
  const bell = readFileSync(new URL("../components/collaboration/NotificationBellDropdown.js", import.meta.url), "utf8");

  assert.doesNotMatch(shell, /Messages & Files/);
  assert.doesNotMatch(shell, /label:\s*"Notifications"/);
  assert.match(shell, /NotificationBellDropdown/);

  assert.match(clientProj, /ProjectChatDrawer/);
  assert.match(clientProj, /Chat with Freelancer/);
  assert.match(clientProj, /Chat with Team/);
  assert.match(clientProj, /canOpenProjectChat/);
  assert.doesNotMatch(clientProj, /ProjectMessageThread/);

  assert.match(freeProj, /ProjectChatDrawer/);
  assert.match(freeProj, /canOpenProjectChat/);
  assert.doesNotMatch(freeProj, /ProjectMessageThread/);

  // Drawer uses private signed URLs, Realtime scoped per project/assignment, and separates team client chat.
  assert.match(drawer, /getAttachmentDownloadUrl/);
  assert.match(drawer, /uploadSelectionAttachment/);
  assert.match(drawer, /filter:\s*`\$\{filterCol\}=eq\.\$\{targetId\}`/);
  assert.match(drawer, /team_client_messages/);
  assert.doesNotMatch(drawer, /team_internal_messages|team-internal-files/);

  // Notification dropdown supports mark read, mark all read, safe redirect sanitization, and Realtime.
  assert.match(bell, /sanitizeNotificationLink/);
  assert.match(bell, /isVisibleNotification/);
  assert.match(bell, /markNotificationRead/);
  assert.match(bell, /markAllNotificationsRead/);
  assert.match(bell, /View all notifications/);

  // Legacy routes remain intact and role-guarded for bookmarks and deep links.
  for (const rel of [
    "../app/client/messages/page.js",
    "../app/freelancer/messages/page.js",
    "../app/client/notifications/page.js",
    "../app/freelancer/notifications/page.js",
  ]) {
    const src = readFileSync(new URL(rel, import.meta.url), "utf8");
    assert.match(src, /RoleGuard/);
  }
});
