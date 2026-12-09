/* Shared types for the type check (npm run typecheck, app/tsconfig.check.json). Types only: nothing here exists at run time.
 * The shapes follow app/CONTRACT.md. A file opts in with `// @ts-check` on its first line and an entry in tsconfig.check.json.
 * Globals are declared here only while the file that defines them is outside the checked set: when a defining file joins
 * (core.js for S, ui-base.js for the registries), delete its declarations below or tsc reports a redeclaration. */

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

/** Task, v2 data model (CONTRACT.md "Task"). Modules add more fields; unknown keys are allowed. */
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
  steps?: { id: string; text: string; done: boolean }[];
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
  [key: string]: unknown;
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
  [key: string]: unknown;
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
  [key: string]: unknown;
}

/** Synced settings (core.js defaultSettings() plus the keys modules add; CONTRACT.md). */
interface Settings {
  schema?: number;
  areas?: { id: string; name: string; [key: string]: unknown }[];
  contexts?: string[];
  tagColors?: Record<string, string>;
  language?: string;
  timeZone?: string;
  weekStart?: number;
  [key: string]: unknown;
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
  [key: string]: unknown;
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

/* ---------- globals defined by files outside the checked set ---------- */
/** core.js */
declare const S: AppState;
/** ui-base.js / core.js registries */
declare const ROUTES: ((route: string) => object | null)[];
declare const BODY: Record<string, (meta: object) => string>;
declare const ACT: Record<string, (el: HTMLElement, event: Event, ctx: { id?: string; v?: string; task?: Task }) => unknown>;
declare const AFTER: ((meta: object) => void)[];
declare const NAV_EXTRA: object[];
declare const DRAWER_SECTIONS: ((task: Task) => string)[];
declare const ROW_META: ((task: Task) => string)[];
declare const SETTINGS_SECTIONS: { id: string; title: () => string; html: () => string; [key: string]: unknown }[];
declare const SWEEP_HOOKS: (() => void)[];
declare const COMPLETE_HOOKS: ((task: Task, next: Task | null) => void)[];
/** ui-base.js: load a script once (lib/inbound.js load() fetches lib/inbound-schemas.js with it) */
declare const lzSrc: (src: string) => Promise<void>;

/** Node's CommonJS footer (`if (typeof module !== "undefined") module.exports = X`) and Buffer fallbacks in pure modules. */
declare var module: any;
declare var Buffer: any;

interface Window {
  /** js/core/storage.js */
  TrellisStorage: typeof TrellisStorage;
  /** js/core/store.js test hook: the last change sets (ids only). */
  TSTORE: { log: { seq: number; origin: string; origins: string[]; ops: { coll: string; id?: string; kind: string }[] }[]; max: number; clear(): void };
  /** Native / PWA builds: "desktop" | "android" | "ios" | "pwa" (scripts/build-web.js). */
  TRELLIS_PLATFORM?: string;
}
