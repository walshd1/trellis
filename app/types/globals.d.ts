/* Shared types for the type check (npm run typecheck = scripts/typecheck.js; docs/testing.md "Type check"). Types only:
 * nothing here exists at run time.
 * - app/tsconfig.check.json checks every app/js script (checkJs, not strict); the lib globals below come from the
 *   strictly checked ES-module sources in app/src/lib (app/src/tsconfig.json), not the generated app/lib copies. What it still reports is held
 *   by the per-file ratchet app/types/tsc-baseline.json: a file may not get more errors; `node scripts/typecheck.js
 *   --update` lowers the baseline after a fix. app/tsconfig.strict.json checks the critical sync / security / store files
 *   with strict on and must stay at zero errors.
 * - The record shapes follow app/CONTRACT.md. A global defined by a classic script (top-level const / function, no
 *   CommonJS footer) is global to tsc already: type it with JSDoc where it is defined, not here.
 * - A file with a CommonJS footer is a module to tsc, so its globals are declared below from the defining file's own
 *   inferred types (typeof import / its `Globals` typedef). A new global from such a file: add it there and here.
 * - Globals set on window from inside an IIFE are `any` below until their shape is written. */

/** Local wall-clock date "YYYY-MM-DD" or date-time "YYYY-MM-DDTHH:MM" (no time zone; CONTRACT.md "Date/time"). */
type WallDate = string;
/** Epoch milliseconds (real UTC instants: createdAt, updatedAt, deletedAt, …). */
type EpochMs = number;

/** Recurrence rule (CONTRACT.md "Recurrence Rule"; js/core/recur.js). */
interface Rule {
  freq: "hour" | "day" | "week" | "month" | "year";
  interval: number;
  byDay?: number[];
  byMonthDay?: number[];
  nthWeekday?: { n: 1 | 2 | 3 | 4 | -1; wd: number };
  lastWeekdayOfMonth?: boolean;
  strategy: "strict" | "fluid" | "exact" | "defer";
  anchorDay?: number;
  ends: { type: "never" } | { type: "on"; date: WallDate } | { type: "after"; count: number };
  occurrence?: number;
  resetChecklist?: boolean;
  paused?: boolean;
}

/** Reminder (CONTRACT.md "Reminder"). */
type Reminder =
  | { id: string; type: "abs"; at: WallDate }
  | { id: string; type: "rel"; anchor: "due" | "start" | "end"; offsetMin: number };

type TaskStatus = "inbox" | "next" | "waiting" | "someday" | "reference" | "done" | "archived";

/** Task, v2 data model (CONTRACT.md "Task"). Modules add more fields; other keys are `any`. */
interface Task {
  v?: 2;
  id: string;
  title: string;
  notes?: string;
  status: TaskStatus;
  cancelled?: boolean;
  projectId?: string | null;
  sectionId?: string | null;
  areaId?: string | null;
  workspaceId?: string;
  contexts?: string[];
  tags?: string[];
  priority?: 0 | 1 | 2 | 3 | 4 | 5;
  energy?: "low" | "medium" | "high" | null;
  assignee?: string;
  estimate?: number | null;
  start?: WallDate | null;
  due?: WallDate | null;
  end?: WallDate | null;
  reviewAt?: WallDate | null;
  planned?: WallDate | null;
  evening?: WallDate | null;
  sequential?: boolean;
  relations?: { kind: string; taskId: string }[];
  relStart?: { amount: number; unit: "minute" | "hour" | "day" | "week" } | null;
  recurrence?: Rule | null;
  reminders?: Reminder[];
  steps?: { id: string; text: string; done: boolean; who?: string; due?: string }[]; // who, due: js/plane/step-details.js
  taskMode?: "task" | "list";
  links?: { title: string; url: string }[];
  focused?: boolean;
  starred?: boolean;
  myDay?: WallDate | null;
  createdAt?: EpochMs | null;
  updatedAt?: EpochMs | null;
  completedAt?: EpochMs | null;
  archivedAt?: EpochMs | null;
  deletedAt?: EpochMs | null;
  [key: string]: any;
}

/** Project (CONTRACT.md "Project fields"). */
interface Project {
  v?: 2;
  id: string;
  name: string;
  status?: "active" | "waiting" | "someday" | "archived";
  areaId?: string | null;
  workspaceId?: string;
  reviewAt?: WallDate | null;
  reviewEvery?: { n: number; unit: "day" | "week" | "month" } | null;
  lastReviewedAt?: EpochMs | null;
  start?: WallDate | null;
  due?: WallDate | null;
  recurrence?: Rule | null;
  autoComplete?: boolean;
  createdAt?: EpochMs | null;
  updatedAt?: EpochMs | null;
  deletedAt?: EpochMs | null;
  [key: string]: any;
}

/** Document page (S.pages; CONTRACT.md "Wave 9 pages collection"). */
interface Page {
  id: string;
  title?: string;
  body?: string;
  parent?: string | null;
  workspaceId?: string;
  blk?: Record<string, unknown>;
  updatedAt?: EpochMs | null;
  deletedAt?: EpochMs | null;
  [key: string]: any;
}

/** Synced settings (core.js defaultSettings() plus the keys modules add; CONTRACT.md). */
interface Settings {
  schema?: number;
  areas?: { id: string; name: string; [key: string]: any }[];
  contexts?: string[];
  tagColors?: Record<string, string>;
  language?: string;
  timeZone?: string;
  weekStart?: number;
  [key: string]: any;
}

type RecordMap<T> = Record<string, T>;

/** The app state (core.js `S`). tasks / projects / pages hold the active workspace's records (js/org-extra.js). */
interface AppState {
  tasks: RecordMap<Task>;
  projects: RecordMap<Project>;
  pages: RecordMap<Page>;
  settings: Settings;
  mode: "loading" | "local" | "device" | "db" | string;
  ready: boolean;
  loadError?: boolean;
  openId: string | null;
  route: string;
  search: string;
  sel: Set<string>;
  ui: Record<string, any>;
  [key: string]: any;
}

/** A storage backend (js/core/storage.js header). */
interface StorageBackend {
  kind: "local" | "indexeddb" | "db" | "sandbox" | string;
  init(): Promise<{ tasks: RecordMap<Task>; projects: RecordMap<Project>; pages?: RecordMap<Page>; settings: Settings | null }>;
  putTask(t: Task): void;
  deleteTask(id: string, ts?: EpochMs): void;
  putProject(p: Project): void;
  deleteProject(id: string, ts?: EpochMs): void;
  putPage?(g: Page): void;
  deletePage?(id: string, ts?: EpochMs): void;
  putSettings(s: Settings): void;
  subscribe?(onChange: (part: Partial<{ tasks: RecordMap<Task>; projects: RecordMap<Project>; pages: RecordMap<Page>; settings: Settings | null }>) => void): void;
  flush?(): unknown;
}


/* ---------- Store (js/core/store.js keeps its own copies of these inside its IIFE) ---------- */
/** Where a change came from (Store.withOrigin). */
type StoreOrigin = "local" | "remote" | "sync" | "load" | "migrate" | "restore" | "import" | "sandbox" | "timer" | "system";
/** The record collections. */
type RecColl = "tasks" | "projects" | "pages";
/** One write in a change set (store.js Op). */
interface StoreOp {
  coll: RecColl | "settings";
  id?: string;
  kind: "put" | "delete" | "replace";
  rec?: any;
  ts?: number;
  touch?: boolean;
  stored?: boolean;
  origins?: StoreOrigin[];
  /** The record's committed JSON before this write. */
  prev?: string;
  fields?: string[] | null;
  keys?: string[];
  reject?: string | boolean;
}
/** What Store.on("change") listeners get (store.js ChangeSet). */
interface StoreChangeSet {
  seq: number;
  origin: StoreOrigin;
  origins: StoreOrigin[];
  at: number;
  ops: StoreOp[];
}
/** spaceOf(coll, rec, prevJSON) → the space workspace a record belongs to, or null (js/spaces/spaces.js; js/sync/crdt.js). */
type SpaceOf = (coll: string, rec: any, prev?: string) => string | null | undefined;

/* ---------- registry shapes (js/core/ui-base.js and js/core/core.js type their registries with these) ---------- */
/** A route's meta (ROUTES; js/core/ui-base.js): {kind, title, sub, defaults, placeholder, wide, noQuickAdd, …}. */
interface RouteMeta {
  kind: string;
  title?: string;
  [key: string]: any;
}
/** The element a data-act handler gets: whatever carries the data-act / data-form attribute (button, input, select,
 * textarea, or a form whose fields are read by name: f.t.value, f.name.value). No one DOM type fits, so any. */
type ActEl = any;
/** ACT[name](el, event, ctx): handlers are also called directly (ACT.x(), ACT["form:y"](form)), so every argument is optional. */
type ActHandler = (el?: ActEl, event?: Event & { target: any }, ctx?: { id?: string; v?: string; task?: Task; [key: string]: any }) => unknown;
/** A Settings section (SETTINGS_SECTIONS; js/review/flows.js renders them). */
interface SettingsSection {
  id: string;
  title: () => string;
  html: () => string;
  [key: string]: any;
}

/* ---------- globals of files with a CommonJS footer (`if (typeof module …) module.exports = X`) ----------
 * Such a file is a module to tsc, so its top-level names stop being global. They are declared here with the type tsc
 * infers from the defining file: `typeof import(file)` for the exported value, `import(file).Globals[name]` for the
 * other top-level names (each such file lists them in a JSDoc `@typedef {…} Globals` comment next to its footer). */
declare var Lunar: typeof import("../js/calendar/lunar.js");
declare var Engine: typeof import("../js/core/engine.js");
declare var HtmlTag: typeof import("../js/core/html-tag.js");
declare var TrellisIds: typeof import("../js/core/ids.js");
declare var Filter: typeof import("../js/core/parse.js")["Filter"];
declare var ParseCore: typeof import("../js/core/parse-dates.js");
declare var QuickAdd: typeof import("../js/core/parse.js")["QuickAdd"];
declare var Recur: typeof import("../js/core/recur.js");
declare var TrellisStorage: typeof import("../js/core/storage.js");
/** One writer tab and change notices between tabs (js/core/tab-writer.js, Lazy group "tabs"; absent until it loads). */
declare var TrellisTabs: { writer(): boolean; state(): string; tab: string; notice(m: any): void; _apply(m: any): Promise<number> } | undefined;
declare var Store: typeof import("../js/core/store.js");
declare var TRELLIS_VERSION: typeof import("../js/core/version.js");
declare var I18n: typeof import("../js/i18n/i18n.js");
declare var Languages: typeof import("../js/i18n/languages.js");
declare var W9A: typeof import("../js/i18n/leftovers.js");
declare var GTasks: typeof import("../js/integrations/google-tasks.js");
declare var IssueSourcesMore: typeof import("../js/integrations/issue-sources-more.js");
declare var Integrations: typeof import("../js/integrations/jira-omni.js");
declare var Sources: typeof import("../js/integrations/sources.js");
declare var ImportFormats: typeof import("../js/io/importers-more.js");
declare var Importers: typeof import("../js/io/importers.js");
declare var Wave9Pages: typeof import("../js/io/pdf-writer.js");
declare var Zip: typeof import("../js/io/zip.js");
declare var Citations: typeof import("../js/notes/citations-core.js")["Citations"];
declare var Csl: typeof import("../js/notes/csl.js");
declare var WikiLinks: typeof import("../js/notes/note-text.js");
declare var SearchQuery: typeof import("../js/notes/search-query.js")["SearchQuery"];
declare var OM: typeof import("../js/objects/objects.js");
declare var PLH: typeof import("../js/plane/home-analytics.js");
declare var PLI: typeof import("../js/plane/importers.js");
declare var Plane: typeof import("../js/plane/plane.js");
declare var PLT: typeof import("../js/plane/types.js");
declare var PLW: typeof import("../js/plane/work-items.js");
declare var TrellisPlatform: typeof import("../js/platform/platform.js");
declare var TrellisPlatformPure: typeof import("../js/platform/platform-pure.js");
declare var TrellisPlatformIcs: typeof import("../js/platform/platform-ics.js");
declare var TrellisPlatformAi: typeof import("../js/platform/platform-ai.js");
declare var PWASW: typeof import("../js/platform/pwa-sw.js");
declare var W10I: typeof import("../js/platform/web-push.js");
declare var PROP_TYPES: typeof import("../js/projects/database.js")["PROP_TYPES"];
declare var W5B: typeof import("../js/projects/workspace-isolation.js");
declare var OrgX: typeof import("../js/projects/workspaces.js");
declare var Places: typeof import("../js/projects/places.js");
declare var AgendaCore: typeof import("../js/review/agenda-core.js");
declare var CheckinCore: typeof import("../js/review/checkin-core.js");
declare var RewardsCore: typeof import("../js/review/rewards-core.js");
declare var CoachCore: typeof import("../js/review/coach-core.js");
declare var W12U: typeof import("../js/settings/look-presets.js");
declare var TrellisIdentity: typeof import("../js/spaces/identity.js");
declare var TrellisP2PApp: typeof import("../js/spaces/p2p-app.js");
declare var TrellisP2PLan: typeof import("../js/spaces/p2p-lan.js");
declare var TrellisP2PSignal: typeof import("../js/spaces/p2p-signal.js");
declare var TrellisP2PUI: typeof import("../js/spaces/p2p-ui.js");
declare var TrellisPeerRtc: typeof import("../js/spaces/peer-rtc.js");
declare var TrellisPeerSync: typeof import("../js/spaces/peer-sync.js");
declare var TrellisSpacesE2E: typeof import("../js/spaces/spaces-e2e.js");
declare var TrellisSpaces: typeof import("../js/spaces/spaces.js");
declare var TrellisCrdt: typeof import("../js/sync/crdt.js");
declare var SyncFresh: typeof import("../js/sync/freshness.js");
declare var SyncRot: any; // js/sync/sync-rot.js (lazy)
declare var TrellisSyncChannels: typeof import("../js/sync/sync-channels.js");
declare var TrellisDeltaSync: typeof import("../js/sync/sync-delta-state.js");
declare var FolderFSA: typeof import("../js/sync/folder-fsa.js");
declare var TrellisSyncTransports: typeof import("../js/sync/sync-transports.js");
declare var SyncE2E: typeof import("../js/sync/sync.js")["SyncE2E"];
declare var SyncEnc: typeof import("../js/sync/sync.js")["SyncEnc"];
declare var TrellisSync: typeof import("../js/sync/sync.js")["TrellisSync"];
declare var buildSnapshot: typeof import("../js/sync/sync.js")["buildSnapshot"];
declare var syncChannelsFeed: typeof import("../js/sync/sync.js")["syncChannelsFeed"];
declare var syncRegisterChannel: typeof import("../js/sync/sync.js")["syncRegisterChannel"];
declare var TrellisSyncHttp: typeof import("../js/sync/trellis-sync-http.js");
declare var Template: typeof import("../js/tasks/templates.js");
declare var SP: typeof import("../js/tasks/time-tracking.js");
declare var TWA: typeof import("../js/taskwarrior/taskwarrior.js");
declare var AppLockCore: typeof import("../src/lib/applock.js").default;
declare var AtRestCore: typeof import("../src/lib/atrest.js").default;
declare var TrellisBytes: typeof import("../src/lib/bytes.js").default;
declare var TRELLIS_COMMON_PW: typeof import("../src/lib/common-passwords.js").default;
declare var TrellisCrdtFields: typeof import("../src/lib/crdt-fields.js").default;
declare var TrellisDeviceAuth: typeof import("../src/lib/device-auth.js").default;
declare var TrellisDocRender: typeof import("../src/lib/doc-render.js").default;
declare var TrellisDocModel: typeof import("../src/lib/docmodel.js").default;
declare var TrellisEdgelessGeom: typeof import("../src/lib/edgeless-geom.js").default;
declare var TrellisEdgeless: typeof import("../src/lib/edgeless-model.js").default;
declare var FileObj: typeof import("../src/lib/fileobj.js").default;
declare var TrellisGcMark: typeof import("../src/lib/gc-mark.js").default;
declare var TrellisHLC: typeof import("../src/lib/hlc.js").default;
declare var TrellisInbound: typeof import("../src/lib/inbound.js").default;
declare var TrellisKdf: typeof import("../src/lib/kdf.js").default;
declare var ObjModel: typeof import("../src/lib/objmodel.js").default;
declare var TrellisOdf: typeof import("../src/lib/odf.js").default;
declare var TrellisOoxml: typeof import("../src/lib/ooxml.js").default;
declare var TrellisRdv: typeof import("../src/lib/p2p-rdv.js").default;
declare var TrellisPassStrength: typeof import("../src/lib/pass-strength.js").default;
declare var TrellisPeerProto: typeof import("../src/lib/peer-proto.js").default;
declare var TrellisQR: typeof import("../src/lib/qr.js").default;
declare var TrellisRoster: typeof import("../src/lib/roster.js").default;
declare var TrellisSearchRank: typeof import("../src/lib/search-rank.js").default;
declare var TrellisLiveText: typeof import("../src/lib/live-text.js").default;
declare var TrellisY: any;
declare var TrellisSyncDelta: typeof import("../src/lib/sync-delta.js").default;
declare var TrellisSyncMerge: typeof import("../src/lib/sync-merge.js").default;
declare var TrellisTransportSig: typeof import("../src/lib/transport-sig.js").default;
declare var I7: import("../js/i18n/i18n.js").Globals["I7"];
declare var I7h: import("../js/i18n/i18n.js").Globals["I7h"];
declare var I7p: import("../js/i18n/i18n.js").Globals["I7p"];
declare var I7s: import("../js/i18n/i18n.js").Globals["I7s"];
declare var ixLangPickerHTML: import("../js/i18n/languages.js").Globals["ixLangPickerHTML"];
declare var tzWallNow: import("../js/i18n/languages.js").Globals["tzWallNow"];
declare var integrationDrawerHTML: import("../js/integrations/connectors.js").Globals["integrationDrawerHTML"];
declare var SYNC_HOOKS: import("../js/sync/sync.js").Globals["SYNC_HOOKS"];
declare var SYNC_PROVIDERS: import("../js/sync/sync.js").Globals["SYNC_PROVIDERS"];
declare var _syncInFlight: import("../js/sync/sync.js").Globals["_syncInFlight"];
declare var applySnapshot: import("../js/sync/sync.js").Globals["applySnapshot"];
declare var defaultDeviceName: import("../js/sync/sync.js").Globals["defaultDeviceName"];
declare var registerSyncProvider: import("../js/sync/sync.js").Globals["registerSyncProvider"];
declare var syncFlushSaves: import("../js/sync/sync.js").Globals["syncFlushSaves"];
declare var syncGetMcp: import("../js/sync/sync.js").Globals["syncGetMcp"];
declare var syncLiveState: import("../js/sync/sync.js").Globals["syncLiveState"];
declare var syncNow: import("../js/sync/sync.js").Globals["syncNow"];
/** lib/sync-merge.js safeJSON (its JSDoc makes or()'s opts required; callers leave it out). */
declare var SafeJSON: Omit<typeof import("../src/lib/sync-merge.js").default["safeJSON"], "or"> & { or(text: any, fallback: any, opts?: any): any };

/* ---------- globals a file sets on window inside its IIFE (`window.X = …`) ----------
 * tsc cannot see the type of a value built inside a function scope, so these are `any` until someone writes their
 * shape (an interface here, or a typedef the defining file exports). Grouped by defining file. */
/** js/ai/stt-offline.js, js/io/outlook-tasks.js, js/platform/web-push-sync.js, js/sync/dropbox-files.js, js/tasks/link-titles-fetch.js */
declare var W13CM: any;
/** js/core/flush-pending-writes.js */
declare var FDX: any;
/** js/integrations/accounts.js */
declare var SourcesUI: any;
/** js/integrations/plugin-runner.js */
declare var OrgPlugins: any;
/** js/io/import-ui.js */
declare var ImportUI: any;
/** js/io/recovery-snapshots.js */
declare var confirmRetention: any, recoverySnapshot: any;
/** js/io/trello-handoff.js */
declare var W7D: any;
/** js/notes/editor-core.js */
declare var AFE: any;
/** js/notes/pages-store.js */
declare var PagesStore: any;
/** js/notes/pages.js */
declare var AFP: any;
declare var Zettel: any; // js/notes/zettel.js (start-up): the slip box; Zettel.on() says whether Zettelkasten mode is on
/** js/notes/zettel.js */
declare var ZK: any;
/** js/plane/plane.js */
declare var openPalette: any, planeGroupOf: any, planeStateOf: any;
/** js/platform/native-shell.js */
declare var W13D: any;
/** js/platform/web-push-settings.js */
declare var W10IUI: any;
/** js/projects/database.js */
declare var AFDB: any;
/** js/projects/project-menu.js */
declare var STATUS_DROP: any, convertToSectionAsk: any, dropOnStatus: any, openProjMenu: any, secNoteBtnHTML: any, secNotesHTML: any;
/** js/projects/project-pages.js */
declare var ProjectUI: any;
/** js/projects/workspace-isolation.js */
declare var W5BUI: any;
/** js/projects/workspaces.js */
declare var OrgWs: any, wsActive: any, wsAllData: any, wsAllScope: any, wsCarryOver: any, wsPalToggleHTML: any, wsSearchTasks: any, wsTaskHint: any;
/** js/review/flows.js */
declare var SETTINGS_CATEGORY_OF: any, nextActionPrompt: any, openSettingsAt: any, refreshSettings: any;
/** js/review/next-action-fed.js */
declare var W6D: any, napInContext: any;
/** js/security/atrest-side.js */
declare var AtRestSide: { start(mayWrite: () => boolean): void; open(key: CryptoKey): Promise<void>; stop(): Promise<void>; flush(): Promise<void>; isSide(key: string): boolean; KEYS: Set<string> };
/** js/security/atrest.js */
declare var TrellisAtRest: any;
/** js/security/client-hardening.js */
declare var RTC: any;
/** js/security/redaction.js, js/security/sanitizer.js */
declare var W11X: any;
/** js/security/sanitizer.js */
declare var TrellisSanitize: any;
/** js/security/secrets-and-allowlists.js */
declare var TrellisSafe: any, TrellisVault: any, safeColor: any, safeUrl: any;
/** js/settings/list-themes.js */
declare var UX: any;
/** js/settings/settings-search.js */
declare var W10U: any;
/** js/settings/smart-nav-setting.js */
declare var smartNavSettingsHTML: any;
/** js/tasks/break-and-done-sounds.js */
declare var spBreakAlertFx: any, w5uDonePitch: any;
/** js/tasks/checklist-drag.js */
declare var W6U: any;
/** js/tasks/checklist.js */
declare var W9U: any;
/** js/tasks/date-only-reminders.js */
declare var ServerFeatures: any;
/** js/tasks/default-times.js */
declare var W9D: any;
/** js/tasks/due-soon.js */
declare var isDueSoon: any;
/** js/tasks/habits-and-focus.js */
declare var w5uNoiseBuffer: any;
/** js/tasks/interact.js */
declare var Interact: any;
/** js/tasks/pinned-group.js */
declare var W5U: any;
/** js/tasks/planned-overdue.js */
declare var isPlannedOverdue: any, pastPlannedOverdue: any, plannedOverdueTasks: any;
/** js/tasks/rich-notes.js */
declare var W5BRich: any;
/** js/tasks/move-by-hand.js (spvChecklist, spvMoveTask), js/projects/kanban-filter-buckets.js, js/views/palette-scopes.js */
declare var kbFilterGroups: any, kbNoDragNote: any, palScopedItems: any, spvChecklist: any, spvMoveTask: any;
/** js/tasks/task-menu.js */
declare var quickMove: any;
/** js/tasks/task-names-in-views.js */
declare var W7U: any;
/** js/tasks/templates.js */
declare var applyQuickTemplate: any;
/** js/tasks/time-tracking.js */
declare var SPX: any, onModalClose: any, spAddSec: any, spBoardTasks: any, spDay: any, spDayOpen: any, spDurDialog: any, spStart: any, spStop: any, spSubtractRecent: any, spToggle: any, spTotalSec: any;
/** js/tasks/tracking-switch.js */
declare var W5D: any;
/** js/views/smart-lists.js */
declare var TTX: any, moveToDay: any;
/** js/views/karma-and-filter-colors.js */
declare var karmaPenalty: any, karmaPenaltyNote: any;
/** js/views/planner.js */
declare var VX: any;
/** js/views/view-options.js */
declare var attSrc: any, calDayStart: any, calSyncHash: any, fmtDateCustom: any, localAttach: any, paletteHTML: any, searchExtraCount: any, searchFilterList: any, searchHeadActions: any, taskNotesFiles: any, tlExtraCtlHTML: any, tlStatusOk: any;
/** lib/omniproject-source.js */
declare var TrellisOmniSource: any;

/* ---------- run-time environments ---------- */
/** Node's CommonJS footer (`if (typeof module !== "undefined") module.exports = X`) and Buffer fallbacks in pure modules. */
declare var module: any;
declare var Buffer: any;
declare var __dirname: string;
/** Node-only branches (`if (typeof module …) require(…)`). */
declare function require(id: string): any;
/* UMD files in lib/ (`module.exports = api` in Node, root.X = api in the page). */
declare var TrellisBwSources: typeof import("../src/lib/bw-sources.js").default;
declare var TwbLib: typeof import("../src/lib/twb.js").default;
declare var TwPrio: typeof import("../src/lib/tw-prio.js").default;
declare var TwR2Lib: typeof import("../src/lib/tw-r2.js").default;
declare var UrgencyLib: typeof import("../src/lib/urgency.js").default;
/** app/vendor/purify.min.js (DOMPurify), loaded lazily. */
declare var DOMPurify: { sanitize(dirty: string | Node, cfg?: object): any; addHook(name: string, fn: (...args: any[]) => void): void; removeHook(name: string): void; [key: string]: any };

/* Event targets in the app are elements (delegated listeners on document / containers). These optional members let a
 * handler read e.target.closest / dataset / value without a cast; strict code still has to check they exist. `matches`
 * and `id` are any because MediaQueryList (matches: boolean) and RTCDataChannel (id: number) extend EventTarget. */
interface EventTarget {
  closest?(selectors: string): HTMLElement | null;
  matches?: any;
  dataset?: DOMStringMap;
  classList?: DOMTokenList;
  tagName?: string;
  id?: any;
  value?: any;
  checked?: boolean;
  parentElement?: HTMLElement | null;
  selectionStart?: number | null;
  selectionEnd?: number | null;
}
/* Every element the app touches is an HTML (or SVG) element: focus / blur / style / isContentEditable on Element
 * dataset (document.activeElement, e.relatedTarget, closest()). Same signatures as HTMLOrSVGElement / ElementCSSInlineStyle /
 * ElementContentEditable, so HTMLElement still extends them cleanly. */
interface Element {
  focus(options?: FocusOptions): void;
  blur(): void;
  get style(): CSSStyleDeclaration;
  set style(cssText: string);
  readonly isContentEditable: boolean;
  readonly dataset: DOMStringMap;
}

/* querySelector / querySelectorAll with a selector string give HTMLElement (lib.dom says Element): the app only queries
 * HTML. A tag name still gives its own element type. */
interface ParentNode {
  querySelector<K extends keyof HTMLElementTagNameMap>(selectors: K): HTMLElementTagNameMap[K] | null;
  querySelector<E extends Element = HTMLElement>(selectors: string): E | null;
  querySelectorAll<K extends keyof HTMLElementTagNameMap>(selectors: K): NodeListOf<HTMLElementTagNameMap[K]>;
  querySelectorAll<E extends Element = HTMLElement>(selectors: string): NodeListOf<E>;
}

interface Window {
  /** js/core/store.js test hook: the last change sets (ids only). */
  TSTORE: { log: { seq: number; origin: string; origins: string[]; ops: { coll: string; id?: string; kind: string }[] }[]; max: number; clear(): void };
  /** Native / PWA builds: "desktop" | "android" | "ios" | "pwa" (scripts/build-web.js). */
  TRELLIS_PLATFORM?: string;
  /* Read as window.X: set on window by a script (inside an IIFE, or `window.X = X` after a top-level const), by the
   * native shells (Capacitor, __TAURI__, TrellisNative), by vendor scripts loaded lazily (Sortable, katex, mermaid,
   * marked, hashwasm), by claude.ai (claude) or vendor-prefixed browser APIs. `typeof X` where a script defines X. */
  __lastCopied?: any;
  __TAURI__?: any;
  __w7dTrelloReturned?: any;
  AFA: typeof AFA;
  AIB?: any;
  applyTemplate?: any;
  badgeIsDueSoon?: any;
  BarcodeDetector?: any;
  calHolidayAt?: any;
  Capacitor?: any;
  checklistLines?: any;
  claude?: any;
  contextFilterQuery?: any;
  createSelfHostedProvider?: any;
  DevicesUI: typeof DevicesUI;
  documentPictureInPicture?: any;
  effectiveTags?: any;
  eventToTask?: any;
  externalCalendarEvents?: any;
  fdRecorder?: any;
  FileSystemObserver?: any;
  flushPendingWrites?: any;
  focusSessionCount?: any;
  galleryHTML?: any;
  galleryModal?: any;
  galleryTemplates?: any;
  holidayConfig?: any;
  icsFetchText?: any;
  katex?: any;
  LaunchParams?: any;
  launchQueue?: any;
  LF: typeof LF;
  marked?: any;
  mermaid?: any;
  openQuickOpen?: any;
  OXPLG_EXTRA?: any;
  placeEditor?: any;
  planeProjectSettings?: any;
  PROJECT_VIEW_EXT?: any;
  PROJECT_WIDE_KINDS?: any;
  projectViewHTML?: any;
  qoExtraItems?: any;
  qoRecentRank?: any;
  queryLocalFonts?: any;
  recoverySnapshots?: any;
  recRestore?: any;
  reflectionCard?: any;
  rowPlayPomodoro?: any;
  showDirectoryPicker?: any;
  Sortable?: any;
  SpeechRecognition?: any;
  spHabitReminders?: any;
  spStarted?: any;
  spStartGuard?: any;
  spvFilterSuggest?: any;
  spvMdChecklist?: any;
  spvOpenBookmark?: any;
  spvReparseTitle?: any;
  spvSpawnMissed?: any;
  spvTrackRemindTick?: any;
  startQuickTour?: any;
  tagIsDropped?: any;
  taskToProject?: any;
  tlApply?: any;
  tlReorder?: any;
  toggleTagDrop?: any;
  tourExtraSteps?: any;
  TRELLIS_AI?: any;
  TRELLIS_BUILD?: any;
  /** Bundled builds (scripts/bundle.js): file → bundle map that lazy loading goes through. */
  TRELLIS_BUNDLES?: any;
  TRELLIS_CALENDAR_OVERLAYS?: any;
  TRELLIS_DEBUG?: any;
  TRELLIS_PLATFORM_AUTOSYNC?: any;
  TRELLIS_PWA_BOOT_URL?: any;
  TrellisCollab?: any;
  TrellisDevices: typeof TrellisDevices;
  TrellisIcsExpand?: any;
  TrellisNative?: any;
  trellisOpenLink?: any;
  TrellisShareUI: typeof TrellisShareUI;
  TrellisSttLocal?: any;
  TrellisUda?: any;
  trellisUrlAction?: any;
  uxKeyHook?: any;
  W10A: typeof W10A;
  NoteTemplates?: any;
  Search?: any;
  w5bBookmarkHTML?: any;
  W6U_SB_FILL?: any;
  w7dLunarOf?: any;
  W7U_TOUR_AUTO?: any;
  ATREST_ASK_AUTO?: any;
  W9UTable?: any;
  webkitAudioContext?: any;
  webkitOfflineAudioContext?: any;
  webkitSpeechRecognition?: any;
  wsFullState?: any;
  wsSearchAll?: any;
  zkResultsHTML?: any;
}
