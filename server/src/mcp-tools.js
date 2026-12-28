"use strict";
/**
 * The MCP tool definitions of both transports, in one place: the server's Streamable HTTP endpoint (src/mcp.js) and the
 * local stdio helper for desktop clients (src/mcp-stdio.js). A tool both offer is defined once (`shared`), so its title,
 * description, input schema and annotations (readOnlyHint, destructiveHint, idempotentHint, openWorldHint: what a client
 * may run without asking) are the same on both. Every input schema keeps additionalProperties: false.
 *
 * The task and project changes (add, update, delete to Trash; add and update a project) are shared too: the server holds
 * them to the secret's write scope and project limit (src/mcp.js), the helper to --write.
 *
 * Three names differ on purpose: trellis_list_tasks, trellis_get_task and trellis_list_projects. The helper's are a
 * simpler interface (status / includeDone filters, no paging, no version in the answer) over a sync folder or the REST
 * API; the server's page with cursors and return versions. Each transport keeps its own definition of these; the names
 * are part of the plug-in API and do not change.
 *
 * Plain data, frozen; src/mcp.js adds its output schemas to copies. Loaded by src/mcp.js and src/mcp-stdio.js.
 * Tests: test/mcp-tools.test.js (shared definitions equal on both transports), test/mcp-client.test.js,
 * test/mcp-stdio.test.js.
 */

const shared = {
  search: {
    name: "trellis_search",
    title: "Search Trellis",
    description: "Search live Trellis tasks and projects by text (title, notes, tags, contexts, assignee).",
    inputSchema: {
      type: "object",
      properties: { query: { type: "string" }, limit: { type: "integer", minimum: 1, maximum: 200 } },
      required: ["query"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  list_people: {
    name: "trellis_list_people",
    title: "List people",
    description: "The people in Trellis (Settings → People), read-only.",
    inputSchema: { type: "object", properties: { deleted: { type: "boolean" } }, additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  add_task: {
    name: "trellis_add_task",
    title: "Add a Trellis task",
    description: "Create a task. Send `input` to use quick-add syntax in the user's chosen style (Trellis Settings → Quick add; default Mindwtr: natural dates, @context, #tag, +Project, !priority) or `title` with optional fields. `checklist` is a list of step texts; `sectionId` is a section of the project (trellis_list_projects with sections).",
    inputSchema: {
      type: "object",
      properties: {
        input: { type: "string", maxLength: 2000 },
        title: { type: "string", maxLength: 500 },
        notes: { type: "string", maxLength: 100000 },
        projectId: { type: "string" },
        sectionId: { type: "string" },
        status: { type: "string" },
        due: { type: "string" },
        start: { type: "string" },
        tags: { type: "array", items: { type: "string" } },
        contexts: { type: "array", items: { type: "string" } },
        checklist: { type: "array", maxItems: 200, items: { type: "string", maxLength: 500 } },
        priority: { type: "integer", minimum: 0, maximum: 5 },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false },
  },
  update_task: {
    name: "trellis_update_task",
    title: "Update a Trellis task",
    description: "Change task fields (title, notes, status, due, start, projectId, sectionId, tags, contexts, priority …). Pass expectedVersion (the task's ETag) to refuse the change if the task changed since.",
    inputSchema: {
      type: "object",
      properties: { id: { type: "string" }, fields: { type: "object" }, expectedVersion: { type: "string" } },
      required: ["id", "fields"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false },
  },
  delete_task: {
    name: "trellis_delete_task",
    title: "Delete a Trellis task",
    description: "Move a task to Trash (soft delete; trellis_restore_task brings it back). Nothing is removed for good.",
    inputSchema: { type: "object", properties: { id: { type: "string" } }, required: ["id"], additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: true },
  },
  add_project: {
    name: "trellis_add_project",
    title: "Add a Trellis project",
    description: "Create a project. `sections` is a list of section names (the headings its tasks are grouped under); the answer carries each section's id for trellis_add_task.",
    inputSchema: {
      type: "object",
      properties: {
        name: { type: "string", maxLength: 300 },
        notes: { type: "string", maxLength: 100000 },
        areaId: { type: "string" },
        parentId: { type: "string" },
        start: { type: "string" },
        due: { type: "string" },
        sections: { type: "array", maxItems: 50, items: { type: "string", maxLength: 200 } },
      },
      required: ["name"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false },
  },
  update_project: {
    name: "trellis_update_project",
    title: "Update a Trellis project",
    description: "Change project fields (name, notes, status, areaId, parentId, start, due, reviewAt, flow, focused, favorite). `addSections` adds sections by name.",
    inputSchema: {
      type: "object",
      properties: { id: { type: "string" }, fields: { type: "object" }, addSections: { type: "array", maxItems: 50, items: { type: "string", maxLength: 200 } } },
      required: ["id"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false },
  },
  complete_task: {
    name: "trellis_complete_task",
    title: "Complete a Trellis task",
    description: "Complete a task the Trellis way (a repeating task gets its next occurrence). Pass expectedVersion (the task's ETag) to refuse the change if the task changed since.",
    inputSchema: {
      type: "object",
      properties: { id: { type: "string" }, expectedVersion: { type: "string" } },
      required: ["id"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
  },
  archive_task: {
    name: "trellis_archive_task",
    title: "Archive a Trellis task",
    description: "Archive a task. Optional expectedVersion as for trellis_complete_task.",
    inputSchema: {
      type: "object",
      properties: { id: { type: "string" }, expectedVersion: { type: "string" } },
      required: ["id"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
  },
  reopen_task: {
    name: "trellis_reopen_task",
    title: "Reopen a Trellis task",
    description: "Turn a done, archived or cancelled task back into an open one with the same id (status next by default, or inbox, waiting, someday). Refuses tasks in Trash and the finished instance of a repeating task that already has its next one.",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string" },
        status: { type: "string", enum: ["next", "inbox", "waiting", "someday"] },
        expectedVersion: { type: "string" },
      },
      required: ["id"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  restore_task: {
    name: "trellis_restore_task",
    title: "Restore a Trellis task from Trash",
    description: "Bring a task back from Trash.",
    inputSchema: { type: "object", properties: { id: { type: "string" } }, required: ["id"], additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
};

/* The server's tools (src/mcp.js), in tools/list order. */
const SERVER_TOOLS = [
  {
    name: "trellis_get_data",
    title: "Get Trellis snapshot",
    description: "Return the full Trellis sync snapshot (tasks, projects, settings, tombstones) stored on this server, plus its etag.",
    inputSchema: { type: "object", properties: {  }, additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: "trellis_put_data",
    title: "Merge Trellis snapshot",
    description: "Merge a Trellis snapshot into the server copy (newest edit per record wins; deletions are kept). Returns merge stats and the new etag. Never overwrites blindly.",
    inputSchema: {
      type: "object",
      properties: {
        snapshot: {
          description: "A trellis-sync snapshot object ({format:'trellis-sync', version:1, tasks, projects, settings, tombstones}), or the same as a JSON string.",
          type: ["object", "string"],
        },
        ifMatch: {
          type: "string",
          description: "Optional etag from trellis_get_data; the merge is refused if the server copy changed since.",
        },
      },
      required: ["snapshot"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  {
    name: "trellis_capture",
    title: "Capture to Trellis Inbox",
    description: "Create a Trellis Inbox task. The first line of `text` becomes the title (read with the user's quick-add style: default Mindwtr, e.g. dates, @context, #tag, +Project), the full text the notes.",
    inputSchema: {
      type: "object",
      properties: { text: { type: "string", minLength: 1 } },
      required: ["text"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
  },
  shared.search,
  {
    name: "trellis_sync_sources",
    title: "Sync issue and Microsoft 365 sources",
    description: "Fetch the task sources configured on this Trellis Sync server (GitHub / GitLab issues assigned to you, Microsoft To Do, Outlook flagged mail, Planner) and import or update them as Trellis tasks. Pass `sources` to save source settings first (tokens are stored on the server and never returned). Returns per-source counts.",
    inputSchema: {
      type: "object",
      properties: {
        sources: {
          type: "array",
          description: "Optional source settings to save before syncing: [{id?, type: 'github'|'gitlab'|'mstodo'|'outlookMail'|'planner'|'gitea'|'redmine'|'jira'|'openproject'|'azdo'|'linear'|'clickup'|'trello'|'deck'|'youtrack'|'bugzilla'|'pagure'|'taiga'|'phabricator'|'todoist'|'kanboard'|'shortcut'|'trac', token?, user? (Jira e-mail; the login for Bugzilla, Pagure, Kanboard, Trac), baseUrl?, projectName?, writeBack?}]. Omit to sync what is saved.",
          items: { type: "object" },
        },
        ids: { type: "array", items: { type: "string" }, description: "Only sync these source ids." },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
  },
  {
    name: "trellis_notifications",
    title: "E-mail reminders and digest",
    description: "Read or change this account's e-mail notifications on the Trellis Sync server (reminders when they come due, and a daily digest of overdue and due-today tasks). Send `email` to change settings, `verify: true` to send the confirmation e-mail to the address, `confirm` with the code from that e-mail, `test: true` to send a test e-mail, `digest: true` to send the digest now. Mail goes only to a confirmed address. Returns the current settings and whether the server can send mail.",
    inputSchema: {
      type: "object",
      properties: {
        email: {
          type: "object",
          properties: {
            to: { type: "string" },
            reminders: { type: "boolean" },
            digest: { type: "boolean" },
            digestTime: { type: "string", pattern: "^([01]\\d|2[0-3]):[0-5]\\d$" },
          },
          additionalProperties: false,
        },
        test: { type: "boolean" },
        digest: { type: "boolean" },
        verify: { type: "boolean" },
        confirm: { type: "string", pattern: "^tmv_[A-Za-z0-9_-]{43}$" },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  },
  shared.complete_task,
  shared.archive_task,
  shared.reopen_task,
  shared.restore_task,
  shared.list_people,
  {
    name: "trellis_list_tasks",
    title: "List Trellis tasks",
    description: "A page of tasks. Filter by view (a status, or open / all), projectId, a date range on due or start, and text. Returns at most `limit` tasks and a `nextCursor` for the next page. format concise (default) gives the main fields; detailed gives whole records.",
    inputSchema: {
      type: "object",
      properties: {
        view: {
          type: "string",
          enum: ["open", "all", "inbox", "next", "waiting", "someday", "reference", "done", "archived"],
          description: "open (default): not done or archived; all: every live task; or one status.",
        },
        projectId: {
          type: ["string", "null"],
          description: "Only this project's tasks (null: tasks without a project).",
        },
        dateField: {
          type: "string",
          enum: ["due", "start"],
          description: "The date the range applies to (default due).",
        },
        from: {
          type: "string",
          pattern: "^\\d{4}-\\d{2}-\\d{2}$",
          description: "First day of the range (YYYY-MM-DD), inclusive.",
        },
        to: {
          type: "string",
          pattern: "^\\d{4}-\\d{2}-\\d{2}$",
          description: "Last day of the range (YYYY-MM-DD), inclusive.",
        },
        query: { type: "string", maxLength: 1000 },
        cursor: {
          type: "string",
          maxLength: 200,
          description: "nextCursor from the previous page (the same filters).",
        },
        limit: { type: "integer", minimum: 1, maximum: 200 },
        format: { type: "string", enum: ["concise", "detailed"] },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: "trellis_get_task",
    title: "Get a Trellis task",
    description: "One task by id: the whole record, its version (for expectedVersion) and its origin.",
    inputSchema: {
      type: "object",
      properties: { id: { type: "string", maxLength: 80 } },
      required: ["id"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: "trellis_list_projects",
    title: "List Trellis projects",
    description: "A page of live projects with their open task counts. Returns at most `limit` projects and a `nextCursor`.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", maxLength: 1000 },
        cursor: { type: "string", maxLength: 200 },
        limit: { type: "integer", minimum: 1, maximum: 200 },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  shared.add_task,
  shared.update_task,
  shared.delete_task,
  shared.add_project,
  shared.update_project,
];

/* The local helper's tools (src/mcp-stdio.js): read-only ones, then the ones --write adds. */
const HELPER_READ_TOOLS = [
  {
    name: "trellis_list_tasks",
    title: "List Trellis tasks",
    description: "List open Trellis tasks (optionally done ones). Filter by status (inbox, next, waiting, someday, reference, done, archived), projectId or text.",
    inputSchema: {
      type: "object",
      properties: {
        status: { type: "string" },
        projectId: { type: "string" },
        query: { type: "string" },
        includeDone: { type: "boolean" },
        limit: { type: "integer", minimum: 1, maximum: 500 },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: "trellis_get_task",
    title: "Get a Trellis task",
    description: "One task by id, with notes, dates, checklist and links.",
    inputSchema: { type: "object", properties: { id: { type: "string" } }, required: ["id"], additionalProperties: false },
    annotations: { readOnlyHint: true },
  },
  {
    name: "trellis_list_projects",
    title: "List Trellis projects",
    description: "Live projects with their status and open task counts.",
    inputSchema: { type: "object", properties: {  }, additionalProperties: false },
    annotations: { readOnlyHint: true },
  },
  shared.search,
  shared.list_people,
];
const HELPER_WRITE_TOOLS = [
  shared.add_task,
  shared.complete_task,
  shared.archive_task,
  shared.reopen_task,
  shared.restore_task,
  shared.update_task,
  shared.delete_task,
  shared.add_project,
  shared.update_project,
];

/** Freeze v and everything in it (the tables are shared by both transports and must not be changed by either). */
function deepFreeze(v) { if (v && typeof v === "object" && !Object.isFrozen(v)) { Object.freeze(v); for (const x of Object.values(v)) deepFreeze(x); } return v; }

module.exports = deepFreeze({ SERVER_TOOLS, HELPER_READ_TOOLS, HELPER_WRITE_TOOLS, SHARED_NAMES: Object.values(shared).map(t => t.name) });
