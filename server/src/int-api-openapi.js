"use strict";
/**
 * The OpenAPI 3.1 description of the public API (src/int-api.js), served at /api/v1/openapi.json. docs/api/openapi.json is
 * a copy: `node server/src/int-api-openapi.js --write` rewrites it, `--check` fails when it is out of date.
 * test/public-api-openapi.test.js checks that every route is documented and every documented operation is a route.
 */

const ref = n => ({ $ref: "#/components/schemas/" + n });
const P = n => ({ $ref: "#/components/parameters/" + n });
const R = n => ({ $ref: "#/components/responses/" + n });
const json = schema => ({ content: { "application/json": { schema } } });
const list = item => ({ type: "object", required: ["data", "next_cursor"], properties: { data: { type: "array", items: item }, next_cursor: { type: ["string", "null"], description: "Pass as `cursor` to get the next page; null on the last page." } } });
const errors = (...codes) => Object.fromEntries(codes.map(c => [String(c), R({ 400: "BadRequest", 401: "Unauthorized", 403: "Forbidden", 404: "NotFound", 409: "Conflict", 412: "PreconditionFailed", 415: "UnsupportedMediaType", 422: "Unprocessable", 429: "TooManyRequests" }[c])]));
const STD = [401, 403, 429];
/** An operation: summary, scope, params, body schema, answers. */
function op(id, summary, { scope = null, params = [], body = null, ok = null, okStatus = "200", etag = false, extra = [], open = false, description = undefined, tags = [] } = {}) {
  const o = { operationId: id, summary, tags };
  if (description) o.description = description;
  if (open) o.security = [];
  else if (scope) { o.security = [{ bearer: [] }]; o["x-required-scope"] = scope; }
  if (params.length) o.parameters = params;
  if (body) o.requestBody = { required: true, content: { "application/json": { schema: body } } };
  const answer = okStatus === "204" ? { description: "Done; no body." } : Object.assign({ description: "OK" }, ok ? json(ok) : {});
  if (etag) answer.headers = { ETag: { description: "The resource's version, for If-Match.", schema: { type: "string" } } };
  o.responses = Object.assign({ [okStatus]: answer }, errors(...(open ? [] : STD), ...extra));
  return o;
}
const ID = P("id"), WRITE = [P("IfMatch"), P("IdempotencyKey")];

function spec() {
  const task = ["Tasks"], proj = ["Projects"], com = ["Comments"], tok = ["Tokens"], hook = ["Webhooks"], misc = ["Meta"];
  return {
    openapi: "3.1.0",
    info: {
      title: "Trellis API", version: "1.0.0",
      description: "The public, versioned REST API of a Trellis sync server. Turn it on with TRELLIS_SYNC_PUBLIC_API=1. Every request works inside the library of the token it carries. Errors are RFC 9457 problem details. See docs/api/README.md for examples, scopes, versioning and the deprecation policy.",
      license: { name: "MIT", identifier: "MIT" },
    },
    servers: [{ url: "/api/v1" }],
    security: [{ bearer: [] }],
    tags: [{ name: "Meta" }, { name: "Tasks" }, { name: "Comments" }, { name: "Projects" }, { name: "Tags" }, { name: "Search" }, { name: "Tokens" }, { name: "Webhooks" }],
    paths: {
      "/": { get: op("getIndex", "What this API is and where its description lives", { open: true, tags: misc, ok: { type: "object" } }) },
      "/openapi.json": { get: op("getOpenApi", "This document", { open: true, tags: misc, ok: { type: "object" } }) },
      "/me": { get: op("getMe", "The token you are using: kind, scopes, expiry", { scope: "any", tags: misc, ok: ref("Me") }) },
      "/tasks": {
        get: op("listTasks", "List tasks (open ones unless include_done or status is given)", { scope: "tasks:read", tags: task, ok: list(ref("Task")), extra: [400],
          params: [P("cursor"), P("limit"), { name: "status", in: "query", schema: { type: "string", enum: ["inbox", "next", "waiting", "someday", "reference", "done", "archived"] } }, { name: "projectId", in: "query", schema: { type: "string" }, description: "Empty for tasks without a project." },
            { name: "tag", in: "query", schema: { type: "string" } }, { name: "q", in: "query", schema: { type: "string", maxLength: 200 } }, { name: "include_done", in: "query", schema: { type: "boolean" } }, { name: "updated_since", in: "query", schema: { type: "string", format: "date-time" } }] }),
        post: op("createTask", "Create a task", { scope: "tasks:write", tags: task, params: [P("IdempotencyKey")], body: ref("TaskInput"), ok: ref("Task"), okStatus: "201", etag: true, extra: [400, 404, 415, 422] }),
      },
      "/tasks/{id}": {
        get: op("getTask", "Get a task", { scope: "tasks:read", tags: task, params: [ID], ok: ref("Task"), etag: true, extra: [404] }),
        patch: op("updateTask", "Change a task (only the fields sent)", { scope: "tasks:write", tags: task, params: [ID, ...WRITE], body: ref("TaskInput"), ok: ref("Task"), etag: true, extra: [400, 404, 412, 415, 422] }),
        delete: op("deleteTask", "Move a task to Trash", { scope: "tasks:write", tags: task, params: [ID, ...WRITE], okStatus: "204", extra: [404, 412] }),
      },
      "/tasks/{id}/complete": { post: op("completeTask", "Complete a task (a repeating task gets its next occurrence)", { scope: "tasks:write", tags: task, params: [ID, ...WRITE], ok: ref("Task"), etag: true, extra: [404, 412] }) },
      "/tasks/{id}/comments": {
        get: op("listComments", "List a task's comments", { scope: "comments:read", tags: com, params: [ID, P("cursor"), P("limit")], ok: list(ref("Comment")), extra: [400, 404] }),
        post: op("addComment", "Add a comment", { scope: "comments:write", tags: com, params: [ID, ...WRITE], body: { type: "object", required: ["text"], properties: { text: { type: "string", minLength: 1, maxLength: 10000 } } }, ok: ref("Comment"), okStatus: "201", etag: true, extra: [400, 404, 409, 412, 415, 422] }),
      },
      "/tasks/{id}/comments/{commentId}": { delete: op("deleteComment", "Remove a comment", { scope: "comments:write", tags: com, params: [ID, { name: "commentId", in: "path", required: true, schema: { type: "string", pattern: "^[A-Za-z0-9_-]{1,80}$" } }, ...WRITE], okStatus: "204", extra: [404, 412] }) },
      "/projects": {
        get: op("listProjects", "List projects (the app's projects and lists)", { scope: "projects:read", tags: proj, params: [P("cursor"), P("limit"), { name: "q", in: "query", schema: { type: "string" } }], ok: list(ref("Project")), extra: [400] }),
        post: op("createProject", "Create a project", { scope: "projects:write", tags: proj, params: [P("IdempotencyKey")], body: ref("ProjectInput"), ok: ref("Project"), okStatus: "201", etag: true, extra: [400, 415, 422] }),
      },
      "/projects/{id}": {
        get: op("getProject", "Get a project", { scope: "projects:read", tags: proj, params: [ID], ok: ref("Project"), etag: true, extra: [404] }),
        patch: op("updateProject", "Change a project", { scope: "projects:write", tags: proj, params: [ID, ...WRITE], body: ref("ProjectInput"), ok: ref("Project"), etag: true, extra: [400, 404, 412, 415, 422] }),
        delete: op("deleteProject", "Move a project to Trash", { scope: "projects:write", tags: proj, params: [ID, ...WRITE], okStatus: "204", extra: [404, 412] }),
      },
      "/tags": { get: op("listTags", "Tags in use, with how many tasks carry each", { scope: "tags:read", tags: ["Tags"], ok: list(ref("Tag")) }) },
      "/search": { get: op("search", "Search tasks and projects (50 of each at most)", { scope: "tasks:read or projects:read", tags: ["Search"], params: [{ name: "q", in: "query", required: true, schema: { type: "string", minLength: 1, maxLength: 200 } }], ok: ref("SearchResult"), extra: [400] }) },
      "/tokens": {
        get: op("listTokens", "List personal access tokens (never their secrets)", { scope: "library token", tags: tok, ok: list(ref("Token")) }),
        post: op("createToken", "Create a personal access token; its secret is shown in this answer only", { scope: "library token", tags: tok, params: [P("IdempotencyKey")], body: ref("TokenInput"), ok: ref("TokenCreated"), okStatus: "201", extra: [409, 415, 422] }),
      },
      "/tokens/{id}": { delete: op("revokeToken", "Revoke a token (the library token revokes any; a token can revoke itself)", { scope: "library token or the token itself", tags: tok, params: [ID, P("IdempotencyKey")], okStatus: "204", extra: [404] }) },
      "/webhooks": {
        get: op("listWebhooks", "List webhook subscriptions", { scope: "webhooks:manage", tags: hook, ok: { allOf: [list(ref("Webhook")), { type: "object", properties: { events: { type: "array", items: { type: "string" } } } }] } }),
        post: op("createWebhook", "Subscribe a URL to events; the signing secret is shown in this answer only", { scope: "webhooks:manage", tags: hook, params: [P("IdempotencyKey")], body: ref("WebhookInput"), ok: ref("WebhookCreated"), okStatus: "201", extra: [409, 415, 422] }),
      },
      "/webhooks/{id}": {
        get: op("getWebhook", "Get a webhook subscription", { scope: "webhooks:manage", tags: hook, params: [ID], ok: ref("Webhook"), extra: [404] }),
        patch: op("updateWebhook", "Change a subscription (active: true turns a disabled one on again; rotate_secret: true gives a new secret)", { scope: "webhooks:manage", tags: hook, params: [ID, P("IdempotencyKey")], body: ref("WebhookInput"), ok: ref("Webhook"), extra: [404, 415, 422] }),
        delete: op("deleteWebhook", "Remove a subscription", { scope: "webhooks:manage", tags: hook, params: [ID, P("IdempotencyKey")], okStatus: "204", extra: [404] }),
      },
      "/webhooks/{id}/deliveries": { get: op("listDeliveries", "Recent deliveries (the last 50 of the library)", { scope: "webhooks:manage", tags: hook, params: [ID], ok: list(ref("Delivery")), extra: [404] }) },
      "/webhooks/{id}/test": { post: op("testWebhook", "Send a signed ping event now", { scope: "webhooks:manage", tags: hook, params: [ID, P("IdempotencyKey")], ok: { type: "object", properties: { ok: { type: "boolean" }, status: { type: "integer" }, error: { type: ["string", "null"] } } }, extra: [404] }) },
    },
    webhooks: {
      taskEvent: { post: { summary: "A task event (task.created, task.completed, task.updated, task.deleted, ping)", description: "Headers: X-Trellis-Event, X-Trellis-Delivery, X-Trellis-Timestamp (Unix seconds), X-Trellis-Signature: sha256=<hex HMAC-SHA256 of \"<timestamp>.<raw body>\" with the subscription's secret>. Check the signature with a constant-time compare and refuse timestamps more than 5 minutes old. Answer 2xx within 10 seconds; anything else is retried after 1, 5, 30, 120 and 720 minutes.",
        requestBody: { content: { "application/json": { schema: ref("WebhookEvent") } } }, responses: { 200: { description: "Received" } } } },
    },
    components: {
      securitySchemes: { bearer: { type: "http", scheme: "bearer", description: "A personal access token (tpat_…), an older API token (tapi_…, mapped to the :read / :write scopes) or the library's own token (every scope)." } },
      parameters: {
        id: { name: "id", in: "path", required: true, schema: { type: "string", pattern: "^[A-Za-z0-9_-]{1,80}$" } },
        cursor: { name: "cursor", in: "query", schema: { type: "string" }, description: "The next_cursor of the previous page." },
        limit: { name: "limit", in: "query", schema: { type: "integer", minimum: 1, maximum: 200, default: 50 } },
        IfMatch: { name: "If-Match", in: "header", schema: { type: "string" }, description: "The ETag you read; a stale one gets 412 and nothing changes." },
        IdempotencyKey: { name: "Idempotency-Key", in: "header", schema: { type: "string", minLength: 1, maxLength: 255 }, description: "Replays the first answer for 24 hours (same token, same request); the same key with another request is 422." },
      },
      responses: Object.fromEntries([["BadRequest", "The request is malformed (bad cursor, limit or parameter)"], ["Unauthorized", "No token, or one that is unknown, expired or revoked"], ["Forbidden", "The token lacks the scope or may not touch that project"], ["NotFound", "No such resource in this library"], ["Conflict", "A limit or a concurrent request with the same Idempotency-Key"], ["PreconditionFailed", "If-Match does not match the current version"], ["UnsupportedMediaType", "Send application/json"], ["Unprocessable", "The body fails validation, or an Idempotency-Key was reused"], ["TooManyRequests", "The token's rate limit; see Retry-After"]]
        .map(([k, d]) => [k, { description: d, content: { "application/problem+json": { schema: ref("Problem") } } }])),
      schemas: {
        Problem: { type: "object", required: ["type", "title", "status", "detail", "code"], properties: { type: { type: "string", format: "uri-reference" }, title: { type: "string" }, status: { type: "integer" }, detail: { type: "string" }, code: { type: "string" }, instance: { type: "string" }, required: { type: "string" }, field: { type: "string" }, currentVersion: { type: "string" } } },
        Task: { type: "object", required: ["id", "title", "status"], properties: { id: { type: "string" }, title: { type: "string" }, notes: { type: "string" }, status: { type: "string" }, priority: { type: "integer", minimum: 0, maximum: 5 }, due: { type: ["string", "null"] }, start: { type: ["string", "null"] }, planned: { type: ["string", "null"] }, projectId: { type: ["string", "null"] }, tags: { type: "array", items: { type: "string" } }, contexts: { type: "array", items: { type: "string" } }, starred: { type: "boolean" }, assignee: { type: ["string", "null"] }, commentCount: { type: "integer" }, createdAt: { type: ["string", "null"], format: "date-time" }, updatedAt: { type: ["string", "null"], format: "date-time" }, completedAt: { type: ["string", "null"], format: "date-time" }, deleted: { type: "boolean" }, nextTaskId: { type: ["string", "null"], description: "complete only: the next occurrence of a repeating task." } } },
        TaskInput: { type: "object", properties: { title: { type: "string", minLength: 1, maxLength: 500 }, notes: { type: "string" }, status: { type: "string", enum: ["inbox", "next", "waiting", "someday", "reference", "done", "archived"] }, priority: { type: "integer", minimum: 0, maximum: 5 }, due: { type: ["string", "null"], description: "YYYY-MM-DD or YYYY-MM-DDTHH:MM" }, start: { type: ["string", "null"] }, planned: { type: ["string", "null"] }, projectId: { type: ["string", "null"] }, tags: { type: "array", items: { type: "string" } }, contexts: { type: "array", items: { type: "string" } }, starred: { type: "boolean" }, assignee: { type: "string" } } },
        Project: { type: "object", required: ["id", "name"], properties: { id: { type: "string" }, name: { type: "string" }, notes: { type: "string" }, status: { type: ["string", "null"] }, color: { type: ["string", "null"] }, due: { type: ["string", "null"] }, favorite: { type: "boolean" }, createdAt: { type: ["string", "null"], format: "date-time" }, updatedAt: { type: ["string", "null"], format: "date-time" } } },
        ProjectInput: { type: "object", properties: { name: { type: "string", minLength: 1, maxLength: 300 }, notes: { type: "string" }, status: { type: "string" }, color: { type: ["string", "null"] }, due: { type: ["string", "null"] }, favorite: { type: "boolean" } } },
        Comment: { type: "object", required: ["id", "text"], properties: { id: { type: "string" }, text: { type: "string" }, createdAt: { type: ["string", "null"], format: "date-time" } } },
        Tag: { type: "object", required: ["name", "taskCount"], properties: { name: { type: "string" }, taskCount: { type: "integer" } } },
        SearchResult: { type: "object", properties: { query: { type: "string" }, tasks: { type: "array", items: ref("Task") }, projects: { type: "array", items: ref("Project") } } },
        Me: { type: "object", properties: { kind: { type: "string", enum: ["library", "personal_access_token"] }, id: { type: ["string", "null"] }, label: { type: ["string", "null"] }, scopes: { type: "array", items: { type: "string" } }, projects: { type: ["array", "null"], items: { type: "string" } }, expiresAt: { type: ["string", "null"], format: "date-time" } } },
        Token: { type: "object", properties: { id: { type: "string" }, label: { type: "string" }, scopes: { type: "array", items: { type: "string" } }, projects: { type: "array", items: { type: "string" } }, createdAt: { type: "string", format: "date-time" }, expiresAt: { type: ["string", "null"], format: "date-time" }, lastUsedAt: { type: ["string", "null"], format: "date-time" } } },
        TokenInput: { type: "object", required: ["label", "scopes"], properties: { label: { type: "string", maxLength: 100 }, scopes: { type: "array", minItems: 1, items: { type: "string", enum: ["tasks:read", "tasks:write", "projects:read", "projects:write", "tags:read", "comments:read", "comments:write", "webhooks:manage"] } }, expires_in_days: { type: "integer", minimum: 1, maximum: 3650, default: 90 } } },
        TokenCreated: { allOf: [ref("Token"), { type: "object", required: ["token"], properties: { token: { type: "string", description: "Shown once. Store it in a secret store." } } }] },
        Webhook: { type: "object", properties: { id: { type: "string" }, url: { type: "string", format: "uri" }, events: { type: "array", items: { type: "string" } }, active: { type: "boolean" }, label: { type: ["string", "null"] }, lastDeliveryAt: { type: ["string", "null"], format: "date-time" }, lastStatus: { type: ["integer", "null"] }, lastError: { type: ["string", "null"] }, consecutiveFailures: { type: "integer" }, disabledAt: { type: ["string", "null"], format: "date-time" }, disabledReason: { type: ["string", "null"] } } },
        WebhookInput: { type: "object", properties: { url: { type: "string", format: "uri", description: "https; private and local addresses are refused" }, events: { type: "array", items: { type: "string", enum: ["task.created", "task.completed", "task.updated", "task.deleted"] } }, label: { type: "string" }, active: { type: "boolean" }, rotate_secret: { type: "boolean" } } },
        WebhookCreated: { allOf: [ref("Webhook"), { type: "object", required: ["secret"], properties: { secret: { type: "string", description: "The HMAC signing secret. Shown once." } } }] },
        Delivery: { type: "object", properties: { id: { type: "string" }, event: { type: "string" }, at: { type: "string", format: "date-time" }, attempt: { type: "integer" }, status: { type: ["integer", "null"] }, ok: { type: "boolean" }, gaveUp: { type: "boolean" } } },
        WebhookEvent: { type: "object", properties: { id: { type: "string" }, event: { type: "string" }, createdAt: { type: "string", format: "date-time" }, task: { type: ["object", "null"] } } },
      },
    },
  };
}

module.exports = { spec };

if (require.main === module) {
  const fs = require("node:fs"), path = require("node:path");
  const file = path.join(__dirname, "..", "..", "docs", "api", "openapi.json");
  const want = JSON.stringify(spec(), null, 2) + "\n";
  if (process.argv.includes("--check")) { const have = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : ""; if (have !== want) { console.error("docs/api/openapi.json is out of date: run node server/src/int-api-openapi.js --write"); process.exit(1); } }
  else if (process.argv.includes("--write")) { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, want); console.log("wrote", file); }
  else process.stdout.write(want);
}
