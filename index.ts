import https from "node:https";
import { spawnSync } from "node:child_process";
import { writeFileSync, readFileSync, readdirSync, statSync, mkdirSync, existsSync } from "node:fs";
import { basename, resolve, join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

import { collectDecisionRequests, isDecisionRequestItem, renderDecisionRequests } from "./decision-requests.ts";
import type { DecisionRequestReport } from "./decision-requests.ts";
export * from "./decision-requests.ts";
export * from "./progress-deltas.ts";
export * from "./commitment-variance.ts";
import { commitmentCliNumber, readCommitmentVariance } from "./commitment-variance.ts";
import type { CommitmentVarianceInput } from "./commitment-variance.ts";
import { readProgressDeltas } from "./progress-deltas.ts";
import { prepareVerifiedStandupHistory, readVerifiedStandupHistory } from "./verified-history.ts";
import { ProgressRefusal } from "./progress-refusals.ts";
import type { ProgressOptions } from "./progress-deltas.ts";

import {
  admitStandupWindowBoundary, buildStandupWindowPacket, parseStandupWindowMaxEvents,
  readStandupWindowBoundary, readVerifiedStandupWindowJournal, refuseStandupWindow, standupWindowScanIncompleteReasons,
  standupWindowCoverageRegressions, standupWindowDeletedStreams, standupWindowHasCursorCoverage,
  standupWindowUnknownStreams, withStandupWindowBoundaryLock,
} from "./reporting-window.ts";
import type { StandupWindowItemRow, StandupWindowPacket } from "./reporting-window.ts";
export * from "./reporting-window.ts";

import {
  certifyCompleteListResult, inspectCompleteListResult, createPmCliExpectedError, EXIT_CODE,
  PmClient, readSettings, resolveRuntimeStatusRegistry, writeFileAtomic,
} from "@unbrained/pm-cli/sdk";
import type { RuntimeStatusRegistry } from "@unbrained/pm-cli/sdk";
import { classifyStandupItem, DEFAULT_STATUS_REGISTRY } from "./status-roles.ts";
export { classifyStandupItem, hasBlockedByDep } from "./status-roles.ts";
import type {
  CommandHandlerContext,
  ExtensionModule,
  FlagDefinition,
} from "@unbrained/pm-cli/sdk/authoring";

/**
 * Local stand-in for the SDK's `defineExtension` identity helper.
 *
 * Declared here rather than imported so this package keeps a type-only
 * dependency on `@unbrained/pm-cli` and adds no runtime module edge. The
 * generic constraint is the SDK's own, so the extension object is contract-
 * checked against {@link ExtensionModule} exactly as the imported helper would.
 */
const defineExtension = <TModule extends ExtensionModule>(module: TModule): TModule => module;

// ---------------------------------------------------------------------------
// Error contract
// ---------------------------------------------------------------------------

/** Compatibility constructor retaining instanceof checks while the SDK owns expected errors. */
export class CommandError extends Error {
  /** Numeric exit code assigned by the SDK expected-error factory. */
  declare exitCode: number;
  constructor(message: string, exitCode: number = EXIT_CODE.GENERIC_FAILURE) {
    const expected = createPmCliExpectedError(message, { exitCode });
    super(expected.message);
    Object.assign(this, expected);
  }
}

/**
 * Whether a value is absent the way `== null` treats it: `null` or `undefined`.
 *
 * Call sites that used to write `== null` / `!= null` go through this predicate
 * so a missing option and an explicit JSON null still take the same default,
 * without a loose equality that the lint gate rejects.
 *
 * @param value - The option or field to test.
 * @returns True when the value is `null` or `undefined`.
 */
function isNullish(value: unknown): value is null | undefined {
  return value === null || value === undefined;
}

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/**
 * One edge in an item's dependency list, as decoded from canonical `pm list --all` output.
 *
 * Carries the target item id and the relationship kind (e.g. `blocked_by`); the
 * index signature keeps any extra fields the host may add visible without a
 * parse error.
 */
export interface PmDependency {
  id?: string;
  kind?: string;
  [key: string]: unknown;
}

/** An item as `pm list` returns it, reduced to the fields the standup shows. A block is read from `blocked_by` or from a dependency of kind `blocked_by`, whichever is present. */
export interface PmItem {
  id: string;
  title: string;
  status: string;
  type?: string;
  priority?: number;
  tags?: string[];
  milestone?: string;
  release?: string;
  sprint?: string;
  assignee?: string;
  author?: string;
  body?: string;
  created_at?: string;
  updated_at?: string;
  // A `blocked_by` dependency can surface either as a top-level string
  // (item ID or free-text reason) or as one/more entries in `dependencies`
  // with `kind: "blocked_by"`. We surface either under the Blocked section.
  blocked_by?: string;
  /** What the item waits for, in the words of the person who blocked it. */
  blocked_reason?: string;
  dependencies?: PmDependency[];
}

/**
 * Output dialects. `slack` is Slack mrkdwn (`*bold*`), `plain` is text without emphasis marks, `markdown` is
 * CommonMark (`**bold**`, `#` headings) and `blockkit` is a JSON object with the Block Kit `blocks`; `blocks` is
 * accepted as another name for `blockkit`.
 */
export type Format = "slack" | "blockkit" | "markdown" | "plain";
/**
 * Field a standup's items are sub-grouped within each section by.
 *
 * `status` (the default) leaves sections flat; the others nest a sub-header per
 * assignee, sprint, type, or milestone so a reader can scan their own slice.
 */
export type GroupBy = "status" | "assignee" | "sprint" | "type" | "milestone";
/**
 * Canonical name of one standup section.
 *
 * The four fixed buckets the standup renders: work in progress, blocked, done,
 * and up next. Aliases (e.g. `wip`, `closed`, `next`) normalize to these via
 * `SECTION_ALIASES`.
 */
export type SectionKey = "in_progress" | "blocked" | "done" | "up_next";

/**
 * The four standup sections in their canonical render order.
 *
 * Used as the default selection and to iterate sections in a stable order
 * independent of how `--sections` lists them.
 */
export const ALL_SECTIONS: readonly SectionKey[] = [
  "in_progress",
  "blocked",
  "done",
  "up_next",
] as const;

/**
 * The canonical complete-list collection contract this package requires.
 *
 * Only the completeness fields are modelled: `items` is the payload, and
 * `truncated`/`total` are how pm-cli reports in-band that it returned fewer rows
 * than exist. A consumer that reads `items` alone cannot distinguish a complete
 * small tracker from a truncated large one, because both are exit 0 with valid
 * JSON — which is why `total` is carried here rather than inferred from `items`.
 */
/** Canonical whole-corpus arguments used by every standup read. */
export const COMPLETE_LIST_COMMAND_ARGUMENTS = [
  "list", "--all", "--json", "--include-body", "--strict-read", "--no-truncate",
  "--output-budget", "unbounded", "--output-limit", "unbounded", "--output-include", "full",
] as const;

/** Complete-list read-output receipt versions whose fields this package knows. */
const SUPPORTED_READ_OUTPUT_CONTRACT_VERSIONS: ReadonlySet<number> = new Set([1]);

/** Whether an unknown JSON value is a non-array object. */
function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/** Stable diagnostic rendering that distinguishes a missing receipt field. */
function describeReceiptValue(value: unknown): string {
  if (value === undefined) return "<missing>";
  return JSON.stringify(value) ?? String(value);
}

/** Collect the pm 2026.8.21 receipt gaps not yet rejected by the public SDK. */
function supplementalCompleteListFindings(record: Record<string, unknown>): string[] {
  const findings: string[] = [];
  const completeness = isRecord(record.completeness) ? record.completeness : undefined;
  for (const field of ["unreadable_item_count", "unreadable_directory_count"] as const) {
    if (completeness?.[field] !== 0) findings.push(`completeness.${field}=${describeReceiptValue(completeness?.[field])}`);
  }
  const omission = isRecord(record.omission_receipt) ? record.omission_receipt : undefined;
  if (omission === undefined) {
    findings.push("omission_receipt=<missing>");
  } else {
    if (omission.has_omissions !== false) findings.push(`omission_receipt.has_omissions=${describeReceiptValue(omission.has_omissions)}`);
    if (!Number.isSafeInteger(omission.omitted_field_group_count) || omission.omitted_field_group_count !== 0) {
      findings.push(`omission_receipt.omitted_field_group_count=${describeReceiptValue(omission.omitted_field_group_count)}`);
    }
    if (!Array.isArray(omission.omitted_field_groups) || omission.omitted_field_groups.length !== 0) {
      findings.push(`omission_receipt.omitted_field_groups=${describeReceiptValue(omission.omitted_field_groups)}`);
    }
  }
  const rawReadOutput = record.read_output;
  const readOutput = isRecord(rawReadOutput) ? rawReadOutput : undefined;
  if (readOutput === undefined) {
    findings.push(`read_output=${describeReceiptValue(rawReadOutput)}`);
  } else {
    for (const [field, expected] of [
      ["command", "list"], ["within_budget", true], ["strings_compacted", false],
      ["rows_compacted", false], ["result_omitted", false],
    ] as const) {
      if (readOutput[field] !== expected) findings.push(`read_output.${field}=${describeReceiptValue(readOutput[field])}`);
    }
    const contractVersion = readOutput.contract_version;
    if (typeof contractVersion !== "number" || !SUPPORTED_READ_OUTPUT_CONTRACT_VERSIONS.has(contractVersion)) {
      findings.push(`read_output.contract_version=${describeReceiptValue(contractVersion)}`);
    }
    const dimensions = readOutput.requested_dimensions;
    if (!Array.isArray(dimensions)) {
      findings.push(`read_output.requested_dimensions=${describeReceiptValue(dimensions)}`);
    } else {
      for (const dimension of ["include", "amount", "cost"] as const) {
        if (!dimensions.includes(dimension)) findings.push(`read_output.requested_dimensions missing ${dimension}`);
      }
    }
  }
  if (record.output_budget_truncation !== undefined) findings.push("output_budget_truncation=<present>");
  if (record.output_budget_exceeded !== undefined) findings.push("output_budget_exceeded=<present>");
  return findings;
}

/** Decode only a complete, unbounded canonical standup item envelope. */
export function readCompleteStandupItems(parsed: unknown): PmItem[] {
  const record = isRecord(parsed) ? parsed : undefined;
  const sdkFindings = inspectCompleteListResult(parsed).findings.map((finding) => `${finding.code}: ${finding.message}`);
  const findings = record === undefined ? sdkFindings : [...sdkFindings, ...supplementalCompleteListFindings(record)];
  if (record === undefined || findings.length > 0) {
    const count = record && typeof record.count === "number" ? record.count : "unknown";
    const total = record && typeof record.total === "number" ? record.total : "unknown";
    throw new CommandError(
      `pm list --all complete-corpus answer was refused for the standup: ${findings.join("; ")}; `
      + `count=${count} of total=${total}. A partial tracker read would under-report active work.`,
    );
  }
  const rows: PmItem[] = [];
  for (const certifiedItem of certifyCompleteListResult(record).items) {
    const item = certifiedItem as Record<string, unknown>;
    if (typeof item.title !== "string" || typeof item.status !== "string") {
      throw new CommandError(`Refusing unverifiable pm list --all output: item ${certifiedItem.id} needs string title and status.`);
    }
    const row: PmItem = { id: certifiedItem.id, title: item.title, status: item.status };
    for (const field of ["type", "milestone", "release", "sprint", "assignee", "author", "body", "created_at", "updated_at", "blocked_by", "blocked_reason"] as const) {
      if (item[field] !== undefined && typeof item[field] !== "string") {
        throw new CommandError(`Refusing unverifiable pm list --all output: item ${certifiedItem.id} field ${field} must be a string when present.`);
      }
      if (typeof item[field] === "string") row[field] = item[field];
    }
    if (item.priority !== undefined && typeof item.priority !== "number") {
      throw new CommandError(`Refusing unverifiable pm list --all output: item ${certifiedItem.id} priority must be a number when present.`);
    }
    if (typeof item.priority === "number") row.priority = item.priority;
    if (item.tags !== undefined && (!Array.isArray(item.tags) || item.tags.some((tag) => typeof tag !== "string"))) {
      throw new CommandError(`Refusing unverifiable pm list --all output: item ${certifiedItem.id} tags must be strings when present.`);
    }
    if (Array.isArray(item.tags)) row.tags = item.tags as string[];
    if (item.dependencies !== undefined && (!Array.isArray(item.dependencies) || item.dependencies.some((dependency) => !isRecord(dependency)
      || (dependency.id !== undefined && typeof dependency.id !== "string")
      || (dependency.kind !== undefined && typeof dependency.kind !== "string")))) {
      throw new CommandError(`Refusing unverifiable pm list --all output: item ${certifiedItem.id} dependency id and kind must be strings when present.`);
    }
    if (Array.isArray(item.dependencies)) row.dependencies = item.dependencies as PmDependency[];
    rows.push(row);
  }
  return rows;
}

/**
 * The bucketed items a standup renders, produced by filtering and grouping pm items.
 *
 * Holds the four section populations plus a total; when `--yesterday` is set,
 * the done bucket is additionally split into items closed yesterday vs. today
 * (both still subsets of `done`).
 */
export interface StandupData {
  /** Optional public-only decision section, populated by --include-decisions. */
  decisions?: DecisionRequestReport;
  wip: PmItem[];
  blocked: PmItem[];
  done: PmItem[];
  upNext: PmItem[];
  total: number;
  // When `--yesterday` is requested, `done` is split into items closed
  // yesterday (local day) vs. today. Both subsets are subsets of `done`.
  doneYesterday?: PmItem[];
  doneToday?: PmItem[];
}

/**
 * Everything that shapes one standup: the format, the sections, the grouping, the limits and the mention map. The command
 * fills it from its flags; tests build it by hand.
 */
export interface StandupOptions {
  /** Configured lifecycle roles for the current tracker; omitted for pure presentation inputs. */
  statusRegistry?: RuntimeStatusRegistry;
  /** Include explicitly declared decision requests in the periodic presentation. */
  includeDecisions?: boolean;
  channel?: string;
  format: Format;
  includeDone: boolean;
  since?: string;
  groupBy: GroupBy;
  sections: SectionKey[];
  mentionMap: Record<string, string>;
  // Split the Done section into "Done Yesterday" / "Done Today" by the local
  // day boundary. Additive; off by default (single Done section).
  splitYesterday: boolean;
  // Override the default emoji/title for any section. Keyed by SectionKey.
  sectionLabels: Partial<Record<SectionKey, SectionLabelOverride>>;
  // How many open items the "Up Next" section shows (top-N by priority).
  // Defaults to DEFAULT_UP_NEXT (3). `--all-open` sets this to Infinity so the
  // whole open backlog is shown rather than being silently truncated.
  upNextCount: number;
  // Per-section trend deltas vs. a prior standup (from `--compare <path>`).
  // When present and non-empty, a one-line trend summary is rendered in the
  // footer (Block Kit context block / markdown + text output). Absent/empty
  // means no `--compare` was given (or the prior file degraded gracefully).
  trend?: SectionDelta[];
  // Multi-snapshot history (from `--compare <dir>` pointing at a snapshot
  // directory written by `standup export --history-dir`). When present with
  // two or more snapshots, a one-line per-section count sequence is rendered
  // below the trend line. Absent → no history footer.
  history?: SnapshotEntry[];
  // `--include-blockers`: when true, blocked rows are highlighted with a 🚨
  // marker in every format so impediments stand out at a glance. Additive;
  // off by default (blocked rows still render normally in the Blocked section).
  includeBlockers?: boolean;
  // `--team`: when set, only items assigned to one of these assignees are
  // surfaced (items with no assignee are hidden). undefined/empty → no filter.
  team?: string[];
  // `--compact`: render a shorter one-line-per-section standup (item titles
  // only, no per-item bullets / type / priority / grouping sub-headers, empty
  // sections omitted entirely). Additive; off by default.
  compact?: boolean;
}

/** Default number of items shown in the "Up Next" section. */
export const DEFAULT_UP_NEXT = 3;

/**
 * Per-section override of the default emoji and/or title.
 *
 * Set from `--section-label` so a team can rename, say, the "Up Next" bucket or
 * swap its emoji without touching code. Either field is optional; an unset
 * field keeps the built-in default.
 */
export interface SectionLabelOverride {
  emoji?: string;
  title?: string;
}

// ---------------------------------------------------------------------------
// Trend comparison (`--compare`)
// ---------------------------------------------------------------------------

/** Per-section item counts, keyed by the canonical SectionKey. */
export type SectionCounts = Record<SectionKey, number>;

/** One section's delta vs. a prior standup: signed numeric change + direction. */
export interface SectionDelta {
  key: SectionKey;
  prior: number;
  current: number;
  delta: number;
  direction: "up" | "down" | "flat";
}

/** Direction → indicator glyph used in trend output. */
export const TREND_GLYPH: Record<SectionDelta["direction"], string> = {
  up: "▲",
  down: "▼",
  flat: "→",
} as const;

/** One historical standup snapshot: a short label (date) + section counts. */
export interface SnapshotEntry {
  /** Human label for the snapshot, e.g. "2026-06-10" (from the export date). */
  label: string;
  counts: SectionCounts;
}

/** How many snapshots the history footer shows at most (newest last). */
export const HISTORY_MAX_SNAPSHOTS = 8;

// ---------------------------------------------------------------------------
// Option helpers
// ---------------------------------------------------------------------------

/**
 * pm normalizes CLI flags to camelCase at runtime (e.g. `--dry-run` becomes
 * `dryRun`), so reading only the kebab-case key silently misses the value.
 * Read both forms (plus any explicit aliases) to be robust.
 */
function camelCase(key: string): string {
  return key.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());
}

/**
 * Read a boolean option under both the kebab-case and camelCase spellings.
 *
 * pm normalizes CLI flags to camelCase at runtime, so reading only one key
 * silently misses the value; this tries `key` then its {@link camelCase} form
 * and accepts either a real boolean or a truthy/falsy string (`true`/`1`/`yes`/
 * `on` vs `false`/`0`/`no`/`off`). A missing or unrecognized option resolves to
 * `false` so an unset flag never blocks behavior.
 *
 * @param options - The raw flag record handed to the command.
 * @param key - The flag name, in its kebab-case form (e.g. `include-done`).
 * @returns The resolved boolean, or `false` when the option is unset.
 */
export function readBoolOption(
  options: Record<string, unknown>,
  key: string
): boolean {
  for (const candidate of [key, camelCase(key)]) {
    const value = options[candidate];
    if (typeof value === "boolean") return value;
    if (typeof value === "string") {
      const v = value.trim().toLowerCase();
      if (v === "true" || v === "1" || v === "yes" || v === "on") return true;
      if (v === "false" || v === "0" || v === "no" || v === "off") return false;
    }
  }
  return false;
}

/**
 * Read a trimmed, non-empty string option under both flag spellings.
 *
 * Like {@link readBoolOption}, this tries the kebab-case and camelCase keys so a
 * value set under either form is found. A blank or whitespace-only value is
 * treated as absent and skipped, so callers can rely on a non-empty return.
 *
 * @param options - The raw flag record handed to the command.
 * @param key - The flag name, in its kebab-case form.
 * @returns The trimmed value, or `undefined` when the option is unset or blank.
 */
export function readStrOption(
  options: Record<string, unknown>,
  key: string
): string | undefined {
  for (const candidate of [key, camelCase(key)]) {
    const value = options[candidate];
    if (typeof value === "string" && value.trim().length > 0) {
      return value.trim();
    }
  }
  return undefined;
}

/**
 * Parse a `--mention-map` spec mapping pm authors to Slack handles.
 * Accepts `author=@handle,other=@h2` (commas) or semicolon separators.
 * A leading `@` on the handle is optional and normalized on.
 */
export function parseMentionMap(spec: string | undefined): Record<string, string> {
  const map: Record<string, string> = {};
  if (!spec) return map;
  for (const pair of spec.split(/[,;]/)) {
    const eq = pair.indexOf("=");
    if (eq < 0) continue;
    const author = pair.slice(0, eq).trim();
    let handle = pair.slice(eq + 1).trim();
    if (!author || !handle) continue;
    if (!handle.startsWith("@")) handle = `@${handle}`;
    map[author] = handle;
  }
  return map;
}

/**
 * Normalize a `--format` value. Accepts the four public formats plus the
 * legacy `text` alias (== `plain`) and `blocks` (== `blockkit`, the Slack Block
 * Kit `blocks` JSON). Unknown values raise a USAGE CommandError.
 */
export function parseFormat(raw: string | null | undefined): Format {
  if (isNullish(raw)) return "slack";
  const v = raw.trim().toLowerCase();
  if (v === "" || v === "slack") return "slack";
  if (v === "blockkit" || v === "block-kit" || v === "blocks") return "blockkit";
  if (v === "markdown" || v === "md") return "markdown";
  if (v === "plain" || v === "text" || v === "txt") return "plain";
  throw new CommandError(
    `Unknown --format '${raw}'. Valid: slack | blockkit | blocks | markdown | plain.`,
    EXIT_CODE.USAGE
  );
}

/**
 * Parse the `--group-by` value into a {@link GroupBy}, defaulting to `status`.
 *
 * Accepts the canonical field names (and `owner` as an alias for `assignee`).
 * A blank or omitted value resolves to `status`; anything else throws a
 * {@link CommandError} (USAGE) listing the valid choices.
 *
 * @param raw - The raw `--group-by` value, possibly undefined.
 * @returns The resolved grouping field.
 */
export function parseGroupBy(raw: string | null | undefined): GroupBy {
  if (isNullish(raw)) return "status";
  const v = raw.trim().toLowerCase();
  if (v === "" || v === "status") return "status";
  if (v === "assignee" || v === "owner") return "assignee";
  if (v === "sprint") return "sprint";
  if (v === "type") return "type";
  if (v === "milestone") return "milestone";
  throw new CommandError(
    `Unknown --group-by '${raw}'. Valid: status | assignee | sprint | type | milestone.`,
    EXIT_CODE.USAGE
  );
}

const SECTION_ALIASES: Record<string, SectionKey> = {
  in_progress: "in_progress",
  "in-progress": "in_progress",
  wip: "in_progress",
  progress: "in_progress",
  blocked: "blocked",
  done: "done",
  closed: "done",
  up_next: "up_next",
  "up-next": "up_next",
  upnext: "up_next",
  next: "up_next",
};

/**
 * Parse a `--sections` spec (comma/semicolon list) into an ordered, de-duped
 * list of section keys. Empty spec → all sections in default order. An
 * unknown token is a USAGE error rather than a silent drop.
 */
export function parseSections(spec: string | undefined): SectionKey[] {
  if (!spec || !spec.trim()) return [...ALL_SECTIONS];
  const out: SectionKey[] = [];
  for (const raw of spec.split(/[,;]/)) {
    const token = raw.trim().toLowerCase();
    if (!token) continue;
    const key = SECTION_ALIASES[token];
    if (!key) {
      throw new CommandError(
        `Unknown --sections value '${raw.trim()}'. Valid: in_progress | blocked | done | up_next.`,
        EXIT_CODE.USAGE
      );
    }
    if (!out.includes(key)) out.push(key);
  }
  return out.length > 0 ? out : [...ALL_SECTIONS];
}

/**
 * Parse a `--section-labels` spec overriding section titles (and optionally
 * an emoji). Accepts `key=Label,other=Label2` (comma/semicolon separated).
 * The label value may itself lead with an emoji + space, e.g.
 * `blocked=🔥 On Fire` sets emoji "🔥" and title "On Fire"; a label with no
 * leading emoji keeps the section's default emoji and only changes the title.
 * Keys use the same aliases as `--sections` (wip→in_progress, etc.).
 * Unknown keys are a USAGE error rather than a silent drop.
 */
export function parseSectionLabels(
  spec: string | undefined
): Partial<Record<SectionKey, SectionLabelOverride>> {
  const out: Partial<Record<SectionKey, SectionLabelOverride>> = {};
  if (!spec || !spec.trim()) return out;
  for (const pair of spec.split(/[,;]/)) {
    const eq = pair.indexOf("=");
    if (eq < 0) continue;
    const rawKey = pair.slice(0, eq).trim().toLowerCase();
    const rawVal = pair.slice(eq + 1).trim();
    if (!rawKey || !rawVal) continue;
    const key = SECTION_ALIASES[rawKey];
    if (!key) {
      throw new CommandError(
        `Unknown --section-labels key '${rawKey}'. Valid: in_progress | blocked | done | up_next.`,
        EXIT_CODE.USAGE
      );
    }
    // Split on the first space; treat the head as an emoji override only
    // when it carries a non-ASCII codepoint (emoji/symbol). A plain ASCII
    // word is part of the title, so the section keeps its default emoji.
    const spaceIdx = rawVal.indexOf(" ");
    const override: SectionLabelOverride = {};
    if (spaceIdx > 0) {
      const head = rawVal.slice(0, spaceIdx);
      const tail = rawVal.slice(spaceIdx + 1).trim();
      const headHasNonAscii = [...head].some((ch) => ch.codePointAt(0)! > 127);
      if (tail && headHasNonAscii) {
        override.emoji = head;
        override.title = tail;
      } else {
        override.title = rawVal;
      }
    } else {
      override.title = rawVal;
    }
    out[key] = override;
  }
  return out;
}

/**
 * Parse a `--channels` spec (comma/semicolon list) into an ordered, de-duped
 * list of channel targets. Each target is either a Slack channel name
 * (e.g. `#team-eng`) or a full webhook URL — multi-channel posting accepts
 * both (a name is shown in the message; a URL is POSTed to). Empty → [].
 */
export function parseChannels(spec: string | undefined): string[] {
  return splitSpecList(spec);
}

/** True when a channel token is a full webhook URL rather than a name. */
export function isWebhookUrl(token: string): boolean {
  return /^https?:\/\//i.test(token.trim());
}

/**
 * Parse a `--team` spec (comma/semicolon list of assignees) into an ordered,
 * trimmed, de-duped list. Empty spec → [] (no filter). Used by `--team` to
 * filter the standup to items assigned to one of the named team members.
 */
export function parseTeam(spec: string | undefined): string[] {
  return splitSpecList(spec);
}

/**
 * Split a comma-or-semicolon spec into an ordered, trimmed, de-duped list.
 *
 * Shared by `--channels` and `--team`. An empty or whitespace-only spec is
 * no list, not a one-element list of the empty string.
 *
 * @param spec - The raw flag value, or undefined when the flag was omitted.
 * @returns The tokens in first-seen order.
 */
function splitSpecList(spec: string | undefined): string[] {
  if (!spec || !spec.trim()) return [];
  const out: string[] = [];
  for (const raw of spec.split(/[,;]/)) {
    const token = raw.trim();
    if (token && !out.includes(token)) out.push(token);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Schedule (`--schedule`)
// ---------------------------------------------------------------------------

/**
 * A parsed post schedule. `daily` fires every day at HH:MM (local). `cron` is
 * a 5-field cron expression (minute hour day-of-month month day-of-week).
 */
export interface ScheduleSpec {
  kind: "daily" | "cron";
  /** Daily hour (0-23). */
  hour?: number;
  /** Daily minute (0-59). */
  minute?: number;
  /** Cron: per-field sorted unique lists of valid values, `*` → all. */
  fields?: number[][];
  /** Raw user input (for messages / debugging). */
  raw: string;
}

// Valid value ranges for the five cron fields.
const CRON_BOUNDS: Array<[number, number]> = [
  [0, 59], // minute
  [0, 23], // hour
  [1, 31], // day-of-month
  [1, 12], // month
  [0, 6], // day-of-week (0 = Sunday)
];

/** Parse one cron field token into a sorted unique list of valid values. */
function parseCronField(token: string, fieldIndex: number): number[] {
  const [min, max] = CRON_BOUNDS[fieldIndex];
  const expandRange = (lo: number, hi: number, step: number): number[] => {
    const out: number[] = [];
    for (let v = lo; v <= hi; v += step) out.push(v);
    return out;
  };
  const result = new Set<number>();
  for (const part of token.split(",")) {
    const p = part.trim();
    if (p === "") continue;
    let step = 1;
    const slashIdx = p.indexOf("/");
    if (slashIdx >= 0) {
      const s = Number(p.slice(slashIdx + 1));
      if (!Number.isInteger(s) || s < 1) {
        throw new Error(`invalid step '${p.slice(slashIdx + 1)}' in '${p}'`);
      }
      step = s;
    }
    const rangePart = slashIdx >= 0 ? p.slice(0, slashIdx) : p;
    if (rangePart === "*") {
      for (const v of expandRange(min, max, step)) result.add(v);
    } else {
      const dashIdx = rangePart.indexOf("-");
      if (dashIdx >= 0) {
        const loStr = rangePart.slice(0, dashIdx);
        const hiStr = rangePart.slice(dashIdx + 1);
        // Reject empty bounds: Number("") === 0 would accept `-5` (lo=0) or `0-` (hi=0).
        if (!/^\d+$/.test(loStr) || !/^\d+$/.test(hiStr)) {
          throw new Error(`invalid range '${rangePart}'`);
        }
        const lo = Number(loStr);
        const hi = Number(hiStr);
        if (lo < min || hi > max || lo > hi) {
          throw new Error(`invalid range '${rangePart}'`);
        }
        for (const v of expandRange(lo, hi, step)) result.add(v);
      } else {
        // Reject an empty base: Number("") === 0 would accept `/5` as `0/5`.
        if (!/^\d+$/.test(rangePart)) {
          throw new Error(`invalid value '${rangePart}'`);
        }
        const v = Number(rangePart);
        if (v < min || v > max) {
          throw new Error(`invalid value '${rangePart}'`);
        }
        if (slashIdx >= 0) {
          // `n/step` means n..max with step
          for (const x of expandRange(v, max, step)) result.add(x);
        } else {
          result.add(v);
        }
      }
    }
  }
  if (result.size === 0) throw new Error(`empty field '${token}'`);
  return [...result].sort((a, b) => a - b);
}

/**
 * Parse a `--schedule` value. Accepts `HH:MM` (daily, local time) or a 5-field
 * cron expression (minute hour dom month dow). Raises a USAGE CommandError for
 * anything unparseable so a typo is loud rather than silently posting now.
 */
export function parseSchedule(spec: string | undefined): ScheduleSpec | undefined {
  if (!spec || !spec.trim()) return undefined;
  const s = spec.trim();
  const m = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(s);
  if (m) {
    return { kind: "daily", hour: Number(m[1]), minute: Number(m[2]), raw: s };
  }
  const fields = s.split(/\s+/);
  if (fields.length === 5) {
    try {
      const parsed = fields.map((f, i) => parseCronField(f, i));
      return { kind: "cron", fields: parsed, raw: s };
    } catch (err: unknown) {
      // Only parseCronField and native operations run in this try block;
      // each throws Error instances (see runtime coverage evidence).
      throw new CommandError(
        `Invalid --schedule cron expression '${s}': ${(err as Error).message}.`,
        EXIT_CODE.USAGE
      );
    }
  }
  throw new CommandError(
    `Invalid --schedule '${s}'. Use HH:MM (daily, local time) or a 5-field cron expression (min hour dom mon dow).`,
    EXIT_CODE.USAGE
  );
}

/**
 * Compute the next epoch-ms fire time at/after `now` (exclusive: the next fire
 * is always strictly after `now`). For cron, day-of-month vs day-of-week use
 * standard cron OR semantics when both are restricted. Returns the epoch ms.
 */
export function nextFireTime(spec: ScheduleSpec, now: number = Date.now()): number {
  const start = new Date(now + 60_000); // begin one minute after now
  start.setSeconds(0, 0);

  if (spec.kind === "daily") {
    const hour = spec.hour!;
    const minute = spec.minute!;
    for (let day = 0; day < 366; day++) {
      const d = new Date(start);
      d.setDate(d.getDate() + day);
      d.setHours(hour, minute, 0, 0);
      if (d.getTime() > now) return d.getTime();
    }
    // Should not happen within a year; fall back to now + 24h.
    return now + 86_400_000;
  }

  // cron: minute-by-minute scan, capped at 366 days.
  const [minF, hourF, domF, monF, dowF] = spec.fields!;
  const domAll = domF.length === CRON_BOUNDS[2][1] - CRON_BOUNDS[2][0] + 1;
  const dowAll = dowF.length === CRON_BOUNDS[4][1] - CRON_BOUNDS[4][0] + 1;
  const cap = now + 366 * 86_400_000;
  const t = new Date(start);
  while (t.getTime() <= cap) {
    const min = t.getMinutes();
    const hour = t.getHours();
    const dom = t.getDate();
    const mon = t.getMonth() + 1;
    const dow = t.getDay();
    if (
      minF.includes(min) &&
      hourF.includes(hour) &&
      monF.includes(mon) &&
      // standard cron: if both dom and dow are restricted, match EITHER.
      (domAll || dowAll ? domF.includes(dom) && dowF.includes(dow) : domF.includes(dom) || dowF.includes(dow))
    ) {
      return t.getTime();
    }
    t.setMinutes(t.getMinutes() + 1);
  }
  return now + 86_400_000;
}

/**
 * Resolve the "recently closed" window start (ms epoch) from `--since` and/or
 * `--days`. `--since` is an explicit ISO date/time; `--days <n>` is N days
 * before now. If both are given the *later* (more restrictive) bound wins.
 * Returns NaN when neither is set (no windowing). An invalid `--days` is a
 * USAGE error; an unparseable `--since` is NOT fatal — it emits a warning and
 * is ignored (no window from `--since`), so a typo surfaces loudly instead of
 * silently scoping the Done section to nothing. A `warn` sink is injectable
 * for testing.
 */
export function resolveSinceMs(
  since: string | null | undefined,
  days: number | null | undefined,
  now: number = Date.now(),
  warn: (msg: string) => void = (m) => console.error(m)
): number {
  let bound = NaN;
  if (!isNullish(since) && since.trim() !== "") {
    const ms = Date.parse(since);
    if (isNaN(ms)) {
      warn(
        `warning: ignoring unparseable --since '${since}' (expected an ISO date/time, e.g. 2026-06-01). ` +
          `The Done window from --since is not applied.`
      );
    } else {
      bound = ms;
    }
  }
  if (!isNullish(days)) {
    if (!Number.isFinite(days) || days < 0) {
      throw new CommandError(`Invalid --days value '${days}' (expected a non-negative number).`, EXIT_CODE.USAGE);
    }
    const daysBound = now - days * 86_400_000;
    bound = isNaN(bound) ? daysBound : Math.max(bound, daysBound);
  }
  return bound;
}

/**
 * Resolve how many "Up Next" items to show. `--all-open` (boolean) wins and
 * returns Infinity (show the whole open backlog). Otherwise `--up-next <n>` is
 * a positive integer count; an absent value uses the default. A non-positive
 * or non-integer `--up-next` is a USAGE error rather than a silent fallback.
 */
export function resolveUpNextCount(
  upNextRaw: string | null | undefined,
  allOpen: boolean,
  fallback: number = DEFAULT_UP_NEXT
): number {
  if (allOpen) return Infinity;
  if (isNullish(upNextRaw) || upNextRaw.trim() === "") return fallback;
  const n = Number(upNextRaw.trim());
  if (!Number.isInteger(n) || n < 1) {
    throw new CommandError(
      `Invalid --up-next value '${upNextRaw}' (expected a positive integer, or use --all-open).`,
      EXIT_CODE.USAGE
    );
  }
  return n;
}

/**
 * Parse the `--days` value into a number of days, or undefined when omitted.
 *
 * A blank value resolves to `undefined` (the caller's default applies); a
 * non-numeric value throws a {@link CommandError} (USAGE). Unlike a coercing
 * parse, `Number` rejects trailing junk so `5d` fails loudly rather than
 * silently becoming 5.
 *
 * @param raw - The raw `--days` value, possibly undefined.
 * @returns The parsed day count, or `undefined` when no value was given.
 */
export function parseDays(raw: string | null | undefined): number | undefined {
  if (isNullish(raw) || raw.trim() === "") return undefined;
  const n = Number(raw.trim());
  if (!Number.isFinite(n)) {
    throw new CommandError(`Invalid --days value '${raw}' (expected a number).`, EXIT_CODE.USAGE);
  }
  return n;
}

/**
 * Translate a raw `writeFileSync` failure into a friendly {@link CommandError}
 * (so the exporter aborts with a clean exit 1 + actionable message rather than
 * leaking a Node fs stack trace). Recognizes the common errno cases (missing
 * directory, permission, is-a-directory) and falls back to the raw message.
 *
 * @param path - The path that could not be written.
 * @param err - The raw write failure.
 * @param command - The command named in the message (default `standup export`).
 */
export function writeError(path: string, err: unknown, command = "standup export"): CommandError {
  const code = (err as { code?: string } | null)?.code;
  const detail =
    err instanceof Error ? err.message : typeof err === "string" ? err : String(err);
  let hint: string;
  if (code === "ENOENT") {
    hint = `the parent directory does not exist — create it first or choose an existing path`;
  } else if (code === "EACCES" || code === "EPERM") {
    hint = `permission denied — check write access to that location`;
  } else if (code === "EISDIR") {
    hint = `that path is a directory, not a file`;
  } else {
    hint = detail;
  }
  return new CommandError(
    `${command}: could not write to '${path}': ${hint}.`,
    EXIT_CODE.GENERIC_FAILURE
  );
}

// ---------------------------------------------------------------------------
// Data fetch
// ---------------------------------------------------------------------------

// Node's spawnSync defaults to a 1 MiB stdout cap, which a mature tracker's JSON
// dump passes at a few hundred items. Past that the child is killed with ENOBUFS,
// status null and EMPTY stderr, so the failure surfaces with nothing to diagnose
// (and at larger sizes stdout is genuinely truncated mid-document).
// 64 MiB matches the cap the sibling pm packages settled on.
/** Read-buffer cap for `pm` output, in bytes. 64 MiB by default; override with the
 * `PM_JSON_MAX_BUFFER` env var. Resolved per call so the override takes effect
 * without an import-order dependency. Invalid or non-positive values fall back to
 * the default rather than silently disabling the guard. */
export function pmJsonMaxBuffer(): number {
  // Number(), not parseInt(): parseInt("64MiB") silently yields 64, which would
  // impose a 64-BYTE cap and break every ordinary read while appearing to honor
  // the documented invalid-value fallback. Number() rejects the whole string.
  const raw = Number(process.env["PM_JSON_MAX_BUFFER"]);
  return Number.isSafeInteger(raw) && raw > 0 ? raw : 64 * 1024 * 1024;
}

/** Name the real cause of a failed `pm` read. A stdout overrun kills the child
 * with `status: null` and EMPTY stderr, so without this the failure surfaces as
 * an unexplained error (or, worse, as an empty result set). Exposed so the
 * wording can be regression-tested directly with synthetic errors, mirroring the
 * `describePmNullStatus` convention the sibling pm-csv package uses. */
export function describePmReadFailure(error: Error, limitBytes: number): string {
  const code = (error as NodeJS.ErrnoException).code;
  if (code === "ENOBUFS") {
    return `pm output exceeded the ${limitBytes} byte read buffer. `
      + "The workspace is larger than this integration's read limit; narrow the "
      + "operation or raise PM_JSON_MAX_BUFFER.";
  }
  return `pm read failed: ${error.message}`;
}

/**
 * Retain the Windows argument refusal policy for quotes, line breaks and
 * percent-delimited names even though the launch no longer uses cmd.exe.
 * Validate the captured argv once so changing accessors cannot bypass it.
 * @param argv - Binary path followed by every PM argument.
 * @throws {CommandError} When an argument violates the compatibility policy.
 */
function assertWindowsArguments(argv: readonly string[]): void {
  const withQuote = argv.find((arg) => arg.includes('"'));
  if (withQuote !== undefined) {
    throw new CommandError(
      `Refusing Windows pm argument ${JSON.stringify(withQuote)}: it contains a double quote. `
      + "The cmd.exe compatibility policy still applies. Remove the double quote from the argument."
    );
  }
  const withLineBreak = argv.find((arg) => /[\r\n]/.test(arg));
  if (withLineBreak !== undefined) {
    throw new CommandError(
      `Refusing Windows pm argument ${JSON.stringify(withLineBreak)}: it contains a line break. `
      + "Remove the carriage return or line feed from the argument."
    );
  }
  const offending = argv.find((arg) => /%[^%\r\n]+%/.test(arg));
  if (offending === undefined) return;
  throw new CommandError(
    `Refusing Windows pm argument ${JSON.stringify(offending)}: it contains a %-delimited name. `
    + "The compatibility policy prevents reading a different workspace through variable expansion. "
    + "Rename the path so it contains no %NAME% pair."
  );
}

/** Shell-free executable and discrete arguments for one PM invocation. */
export interface PmLaunch {
  /** Executable passed to spawnSync: Node for Windows JS entries, otherwise the binary. */
  readonly command: string;
  /** Capture and validate one argument snapshot, adding the Node entry when needed. */
  readonly args: (pmArgs: readonly string[]) => string[];
  /** False so Node handles native argv quoting without a command processor. */
  readonly windowsVerbatimArguments: boolean;
}

/**
 * Locate the PM JavaScript entry behind a local or global npm shim.
 * Explicit JS entries are accepted directly. Local .bin shims resolve to the
 * adjacent scoped package; global shims resolve below their npm prefix. A bare
 * pm searches Windows PATH in order. An unresolved wrapper fails closed rather
 * than sending library input to a command processor.
 * @param bin - Explicit entry, npm shim path, or the bare PM fallback.
 * @returns JavaScript entry to pass to the running Node executable.
 * @throws {CommandError} When no supported installed entry is present.
 */
function resolveWindowsPmEntry(bin: string): string {
  if (/\.[cm]?js$/i.test(bin)) return bin;
  const directories = bin === "pm"
    ? (process.env["PATH"] ?? "").split(";").filter((directory) => directory.length > 0)
    : [dirname(bin)];
  for (const directory of directories) {
    for (const entry of [
      join(directory, "..", "@unbrained", "pm-cli", "dist", "cli.js"),
      join(directory, "node_modules", "@unbrained", "pm-cli", "dist", "cli.js"),
    ]) {
      if (existsSync(entry)) return entry;
    }
  }
  throw new CommandError("Cannot resolve the pm JavaScript entry on Windows. Install @unbrained/pm-cli beside a local .bin shim or in the global npm prefix's node_modules directory, or pass its JavaScript entry or a native executable as pmBin to fetchAllItems.");
}

/**
 * Build a shell-free PM launch. Windows npm shims are bypassed by running their
 * JavaScript entry with process.execPath and an argv array. Native executables
 * launch directly. Windows refusals remain compatible with earlier releases.
 * @param bin - Binary path, JavaScript entry, or PATH fallback.
 * @param platform - Target platform; defaults to the running platform.
 * @returns Executable and argv builder with Node's default argument quoting.
 */
export function pmLaunchPlan(bin: string, platform: NodeJS.Platform = process.platform): PmLaunch {
  if (platform !== "win32") {
    return { command: bin, args: (pmArgs) => [...pmArgs], windowsVerbatimArguments: false };
  }
  const native = /\.exe$/i.test(bin);
  return {
    command: native ? bin : process.execPath,
    args: (pmArgs) => {
      const argv = [bin, ...pmArgs];
      assertWindowsArguments(argv);
      return native ? argv.slice(1) : [resolveWindowsPmEntry(argv[0]), ...argv.slice(1)];
    },
    windowsVerbatimArguments: false,
  };
}

/**
 * Resolve the nearest local npm shim from up to four module ancestors, falling
 * back to PM on PATH. Windows launches bypass the shim and use its JS entry.
 * @param moduleUrl - Module location anchoring the bounded installation lookup.
 * @param platform - Target platform; defaults to the running platform.
 * @returns Shell-free launch plan for the resolved installation.
 */
export function resolvePmBin(
  moduleUrl: string = import.meta.url,
  platform: NodeJS.Platform = process.platform
): PmLaunch {
  const shims = platform === "win32" ? ["pm.cmd", "pm"] : ["pm"];
  let dir = dirname(fileURLToPath(moduleUrl));
  for (let i = 0; i < 4; i += 1) {
    for (const shim of shims) {
      const bin = join(dir, "node_modules", ".bin", shim);
      if (existsSync(bin)) return pmLaunchPlan(bin, platform);
    }
    const parent = dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return pmLaunchPlan("pm", platform);
}

/**
 * Wall-clock ceiling for one `pm` read, in milliseconds. 60s by default;
 * override with `PM_READ_TIMEOUT_MS`.
 *
 * `spawnSync` without a `timeout` waits forever, so a wedged `pm` turns a
 * scheduled standup into a hung process rather than a failed one — and a hang
 * is the one failure mode a scheduler cannot report. A kill surfaces as
 * `result.error` with code `ETIMEDOUT`, which the existing failure path already
 * classifies. Resolved per call, and invalid or non-positive values fall back to
 * the default rather than disabling the ceiling.
 */
export function pmReadTimeoutMs(): number {
  const raw = Number(process.env["PM_READ_TIMEOUT_MS"]);
  return Number.isSafeInteger(raw) && raw > 0 ? raw : 60_000;
}

/**
 * Read every item once through the canonical strict, full, doubly-unbounded
 * `list --all` contract, then bucket by status locally. This is a single pm
 * invocation (vs. four list-by-status calls) and gives us bodies, assignees,
 * dependency edges, and timestamps for grouping/windowing.
 *
 * A failed read THROWS a {@link CommandError} rather than degrading to an empty
 * success. The fleet convention (pm-csv, pm-gantt-chart, pm-jira, pm-linear,
 * pm-todos, pm-beads) is to refuse on this condition so a scheduled standup
 * never posts "nothing in progress, nothing blocked" in place of a real read
 * failure; this package previously returned `[]` and exited 0, which is
 * indistinguishable from a genuinely quiet day. The thrown message carries the
 * exit status and stderr, and — when `status` is `null` with empty stderr (a
 * stdout overrun) — an explicit statement that the output exceeded the
 * `maxBuffer` ceiling, via {@link describePmReadFailure}.
 *
 * `pmBin` defaults to {@link resolvePmBin} so the read runs against the
 * `@unbrained/pm-cli` this package declared rather than whichever `pm` comes
 * first on `PATH`. It accepts that returned {@link PmLaunch} or a plain binary
 * path — a string is normalized through {@link pmLaunchPlan}, so an explicitly
 * pinned binary gets the same platform-correct launch instead of bypassing it.
 */
export function fetchAllItems(pmRoot: string, pmBin: string | PmLaunch = resolvePmBin()): PmItem[] {
  const launch = typeof pmBin === "string" ? pmLaunchPlan(pmBin) : pmBin;
  const maxBuffer = pmJsonMaxBuffer();
  // Every launch uses discrete argv and Node's default native quoting.
  const result = spawnSync(
    launch.command,
    launch.args(["--path", pmRoot, ...COMPLETE_LIST_COMMAND_ARGUMENTS]),
    { encoding: "utf-8", maxBuffer, timeout: pmReadTimeoutMs(), windowsVerbatimArguments: launch.windowsVerbatimArguments }
  );
  if (result.error) {
    throw new CommandError(describePmReadFailure(result.error, maxBuffer));
  }
  if (result.status !== 0) {
    // The status has to be in the message: `pm` can exit non-zero with empty
    // stderr, and "pm list --all failed" with no number tells an operator nothing
    // about which failure they are looking at.
    const reason = result.stderr?.trim();
    throw new CommandError(
      `pm list --all failed (exit ${result.status})${reason ? `: ${reason}` : ""}`
    );
  }
  let envelope: unknown;
  try {
    envelope = JSON.parse(result.stdout) as unknown;
  } catch {
    throw new CommandError("Could not parse `pm list --all --json` output.");
  }
  return readCompleteStandupItems(envelope);
}

/** Certify the complete corpus through the invocation's host client. */
async function readSdkStandupCorpus(ctx: Pick<CommandHandlerContext, "pm_root" | "sdk">): Promise<PmItem[]> {
  const client = ctx.sdk?.client ?? new PmClient({ pmRoot: ctx.pm_root, noExtensions: true });
  try {
    return readCompleteStandupItems(await client.listAllComplete({ includeBody: true }));
  } catch (error) {
    if (error instanceof CommandError || error instanceof ProgressRefusal) throw error;
    throw new CommandError(`pm list --all failed: ${String(error)}`);
  }
}

/** Read the certified corpus and verify fresh item history before ordinary standup reports. */
export async function readSdkStandupItems(ctx: Pick<CommandHandlerContext, "pm_root" | "sdk">): Promise<PmItem[]> {
  const items = await readSdkStandupCorpus(ctx);
  for (const item of items) await readVerifiedStandupHistory(ctx.pm_root, item.id);
  return items;
}

/** Resolve tracker lifecycle roles with the SDK's settings loader. */
export async function readStandupStatusRegistry(pmRoot: string): Promise<RuntimeStatusRegistry> {
  return resolveRuntimeStatusRegistry((await readSettings(pmRoot)).schema);
}

/**
 * True when an item's last activity falls within the [sinceMs, now] window.
 * NaN sinceMs means "no window" → always true.
 */
export function withinWindow(item: PmItem, sinceMs: number): boolean {
  if (isNaN(sinceMs)) return true;
  const ts = Date.parse(item.updated_at ?? item.created_at ?? "");
  return isNaN(ts) ? false : ts >= sinceMs;
}

/**
 * Whole days an item has been blocked, for stale-impediment highlighting.
 *
 * Only items that are blocked (by status or a `blocked_by` dependency) are
 * measured; anything else returns `undefined`. The age is measured from the
 * item's `updated_at` (falling back to `created_at`) to `now`, floored to whole
 * days and clamped at zero; an unparseable timestamp yields `undefined`.
 *
 * @param item - The item to measure.
 * @param now - Reference epoch-ms instant (defaults to the current time).
 * @returns The age in whole days, or `undefined` when the item is not blocked or undated.
 */
export function blockedAgeDays(item: PmItem, now: number = Date.now(), registry: RuntimeStatusRegistry = DEFAULT_STATUS_REGISTRY): number | undefined {
  if (!classifyStandupItem(item, registry).blocked) return undefined;
  const ts = Date.parse(item.updated_at ?? item.created_at ?? "");
  if (isNaN(ts)) return undefined;
  return Math.max(0, Math.floor((now - ts) / 86_400_000));
}

/**
 * Local-day key (YYYY-MM-DD in the host's local timezone) for an item's last
 * activity. Used by the `--yesterday` split. Falls back to created_at, then
 * to the empty string when no timestamp is parseable.
 */
export function localDayKey(item: PmItem): string {
  const ts = Date.parse(item.updated_at ?? item.created_at ?? "");
  if (isNaN(ts)) return "";
  return formatLocalDay(new Date(ts));
}

/** Local-day key (YYYY-MM-DD) for a given epoch-ms instant. */
export function localDayKeyOf(ms: number): string {
  return formatLocalDay(new Date(ms));
}

/**
 * Format an instant as a local YYYY-MM-DD key.
 *
 * Shared by the item-activity key and the epoch-ms key so the host timezone
 * and zero-padding cannot drift between those two call sites.
 *
 * @param date - The instant to format in the host's local timezone.
 * @returns The `YYYY-MM-DD` key.
 */
function formatLocalDay(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/**
 * Bucket items into standup sections.
 * `sinceMs` (epoch ms, NaN = no window) filters the Done section to items
 * updated within the window; WIP/blocked/up-next always reflect current state.
 */
export function buildStandupData(
  items: PmItem[],
  opts: StandupOptions,
  sinceMs: number = NaN,
  now: number = Date.now()
): StandupData {
  // `--team`: filter to items assigned to one of the named members. Items
  // with no assignee are hidden when a team filter is active. No filter → all.
  const team = opts.team;
  const visible =
    team && team.length > 0
      ? items.filter((i) => !isNullish(i.assignee) && team.includes(i.assignee))
      : items;
  // Declared requests never enter raw work buckets, including exports without the optional section.
  const work = visible.filter((item) => !isDecisionRequestItem(item));
  const registry = opts.statusRegistry ?? DEFAULT_STATUS_REGISTRY;
  const classified = work.map((item) => ({ item, roles: classifyStandupItem(item, registry) }));
  const wip = classified.filter(({ roles }) => roles.active).map(({ item }) => item);
  const blocked = classified.filter(({ roles }) => roles.blocked).map(({ item }) => item);
  const open = classified.filter(({ roles }) => roles.open).map(({ item }) => item);
  const done = opts.includeDone
    ? classified.filter(({ item, roles }) => roles.done && withinWindow(item, sinceMs)).map(({ item }) => item)
    : [];

  const sortedOpen = [...open].sort((a, b) => (a.priority ?? 9999) - (b.priority ?? 9999));
  const upNextCount = opts.upNextCount ?? DEFAULT_UP_NEXT;
  const upNext = upNextCount === Infinity ? sortedOpen : sortedOpen.slice(0, upNextCount);

  const data: StandupData = { wip, blocked, done, upNext, total: visible.length };
  if (opts.includeDecisions) data.decisions = collectDecisionRequests(visible, { statusRegistry: registry });

  if (opts.splitYesterday && done.length > 0) {
    const todayKey = localDayKeyOf(now);
    const yesterdayKey = localDayKeyOf(now - 86_400_000);
    data.doneToday = done.filter((i) => localDayKey(i) === todayKey);
    data.doneYesterday = done.filter((i) => localDayKey(i) === yesterdayKey);
  }

  return data;
}

// ---------------------------------------------------------------------------
// Section model
// ---------------------------------------------------------------------------

interface SectionDef {
  key: SectionKey;
  emoji: string;
  title: string;
  items: PmItem[];
  emptyNote: string | null;
  withPriority: boolean;
}

const SECTION_META: Record<
  SectionKey,
  { emoji: string; title: string; emptyNote: string | null; withPriority: boolean }
> = {
  in_progress: { emoji: "🏃", title: "In Progress", emptyNote: "nothing in progress", withPriority: false },
  blocked: { emoji: "🚫", title: "Blocked", emptyNote: "nothing blocked", withPriority: false },
  done: { emoji: "✅", title: "Done", emptyNote: null, withPriority: false },
  up_next: { emoji: "📋", title: "Up Next", emptyNote: null, withPriority: true },
};

/**
 * Apply any `--section-labels` override for `key` to the given emoji/title.
 */
function labeled(
  key: SectionKey,
  emoji: string,
  title: string,
  opts: StandupOptions
): { emoji: string; title: string } {
  const ov = opts.sectionLabels[key];
  if (!ov) return { emoji, title };
  return { emoji: ov.emoji ?? emoji, title: ov.title ?? title };
}

/**
 * Resolve the ordered, selected section definitions for the given data.
 * `in_progress` and `blocked` always render (even empty, with their note);
 * `done` and `up_next` only render when they hold items — preserving the
 * historical message shape. `--sections` filters which keys are eligible.
 *
 * When `--yesterday` is active and Done has items, the single Done section is
 * expanded into "Done Yesterday" + "Done Today" (only the non-empty subsets
 * render), preserving the section's position in the ordering.
 */
export function resolveSections(data: StandupData, opts: StandupOptions): SectionDef[] {
  const itemsFor: Record<SectionKey, PmItem[]> = {
    in_progress: data.wip,
    blocked: data.blocked,
    done: data.done,
    up_next: data.upNext,
  };
  const alwaysShow: Record<SectionKey, boolean> = {
    in_progress: true,
    blocked: true,
    done: false,
    up_next: false,
  };
  const out: SectionDef[] = [];
  for (const key of opts.sections) {
    const items = itemsFor[key];
    const meta = SECTION_META[key];

    if (key === "done" && opts.splitYesterday && data.doneYesterday && data.doneToday) {
      const subsets: Array<[string, PmItem[]]> = [
        ["Done Yesterday", data.doneYesterday],
        ["Done Today", data.doneToday],
      ];
      // The day distinction owns the title here, so a --section-labels
      // override for `done` contributes only its emoji (not its title).
      const doneEmoji = opts.sectionLabels.done?.emoji ?? meta.emoji;
      for (const [subTitle, subItems] of subsets) {
        if (subItems.length === 0) continue;
        out.push({ key, emoji: doneEmoji, title: subTitle, items: subItems, emptyNote: meta.emptyNote, withPriority: meta.withPriority });
      }
      continue;
    }

    if (!alwaysShow[key] && items.length === 0) continue;
    const { emoji, title } = labeled(key, meta.emoji, meta.title, opts);
    out.push({ key, emoji, title, items, emptyNote: meta.emptyNote, withPriority: meta.withPriority });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Rendering helpers
// ---------------------------------------------------------------------------

/**
 * Keep text of the tracker from being read as Slack markup. Slack takes `<…>` as a link or a mention, so a title with
 * `<!channel>` would notify everybody and `List<T>` would lose its `<T>`. Other formats show the text as it is.
 */
function trackerText(text: string, format: Format): string {
  if (format === "plain" || format === "markdown") return text;
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** Give the texts of an item that a line shows in the form that the format needs; names stay, for the mention map. */
function itemForFormat(item: PmItem, format: Format): PmItem {
  const shown: PmItem = { ...item, title: trackerText(item.title, format) };
  for (const field of ["type", "blocked_by", "blocked_reason"] as const) {
    const value = item[field];
    if (typeof value === "string") shown[field] = trackerText(value, format);
  }
  if (Array.isArray(item.dependencies)) {
    shown.dependencies = item.dependencies.map((entry) => typeof entry?.id === "string" ? { ...entry, id: trackerText(entry.id, format) } : entry);
  }
  return shown;
}

function typeLabel(item: PmItem): string {
  if (!item.type) return "";
  const label = item.type.charAt(0).toUpperCase() + item.type.slice(1);
  return `[${label}]`;
}

function mentionFor(item: PmItem, mentionMap: Record<string, string>): string {
  const author = item.assignee ?? item.author;
  if (author && mentionMap[author]) return ` (${mentionMap[author]})`;
  return "";
}

/**
 * Render a single item as one compact text line for the standup.
 *
 * Composes an optional type label, the title, an optional priority suffix, and
 * — for blocked items — a parenthesized context naming the blocker and the reason,
 * and flagging staleness once the block age crosses three days. A mapped assignee mention is
 * appended when present. This is the per-item unit the text/markdown renderers
 * concatenate.
 *
 * @param item - The item to render.
 * @param mentionMap - Assignee → Slack mention token map.
 * @param withPriority - When true, append the numeric priority.
 * @returns The composed one-line item string.
 */
export function itemText(item: PmItem, mentionMap: Record<string, string>, withPriority = false, registry: RuntimeStatusRegistry = DEFAULT_STATUS_REGISTRY): string {
  const label = typeLabel(item);
  const title = label ? `${label} ${item.title}` : item.title;
  const prio = withPriority && !isNullish(item.priority) ? ` (priority ${item.priority})` : "";
  const context: string[] = [];
  if (typeof item.blocked_by === "string" && item.blocked_by.trim()) {
    context.push(`blocked by ${item.blocked_by.trim()}`);
  } else if (Array.isArray(item.dependencies)) {
    const blockers = item.dependencies
      .filter((d) => d?.kind?.trim().toLowerCase() === "blocked_by")
      .map((d) => d.id?.trim())
      .filter((id): id is string => Boolean(id));
    if (blockers.length > 0) context.push(`blocked by ${blockers.join(", ")}`);
  }
  const reason = item.blocked_reason?.replace(/\s+/g, " ").trim();
  if (reason && classifyStandupItem(item, registry).blocked) context.push(reason);
  const ageDays = blockedAgeDays(item, Date.now(), registry);
  if (ageDays !== undefined && ageDays >= 3) context.push(`stale ${ageDays}d`);
  const blockedContext = context.length > 0 ? ` (${context.join("; ")})` : "";
  return `${title}${prio}${blockedContext}${mentionFor(item, mentionMap)}`;
}

/**
 * Render one item line, applying `--include-blockers` highlighting (a 🚨
 * prefix on blocked rows) when enabled. Otherwise identical to `itemText`.
 */
function itemLine(item: PmItem, opts: StandupOptions, withPriority: boolean): string {
  const base = itemText(itemForFormat(item, opts.format), opts.mentionMap, withPriority, opts.statusRegistry);
  if (opts.includeBlockers && classifyStandupItem(item, opts.statusRegistry).blocked) return `🚨 ${base}`;
  return base;
}

/**
 * Compact one-line summary of a section: `emoji Title (n): t1; t2; t3` using
 * item titles only (no type/priority/mention/grouping sub-headers). Returns
 * the empty string for empty sections (so they can be omitted entirely).
 */
function compactSectionLine(def: SectionDef, opts: StandupOptions): string {
  if (def.items.length === 0) return "";
  // Honor `--include-blockers`: prefix blocked item titles with 🚨 so the
  // marker is not lost in compact mode (README says blockers are highlighted
  // in every format). Done items are never blockers (see classifyStandupItem).
  const titles = def.items
    .map((i) => (opts.includeBlockers && classifyStandupItem(i, opts.statusRegistry).blocked ? "🚨 " : "") + trackerText(i.title, opts.format))
    .join("; ");
  return `${def.emoji} ${def.title} (${def.items.length}): ${titles}`;
}

function todayISO(): string {
  return new Date().toISOString().slice(0, 10);
}

/**
 * Group a list of items by the configured field (assignee, sprint, type or
 * milestone). Items missing the field bucket under a synthetic "_none" key
 * (rendered as a friendly label). Returns entries sorted by group key for
 * stable output.
 */
export function groupItems(items: PmItem[], groupBy: GroupBy): Array<[string, PmItem[]]> {
  const groups = new Map<string, PmItem[]>();
  for (const item of items) {
    let key: string;
    if (groupBy === "assignee") key = item.assignee ?? "_none";
    else if (groupBy === "sprint") key = item.sprint ?? "_none";
    else if (groupBy === "type") key = item.type ?? "_none";
    else if (groupBy === "milestone") key = item.milestone ?? "_none";
    else key = "_none";
    const bucket = groups.get(key);
    if (bucket) bucket.push(item);
    else groups.set(key, [item]);
  }
  return [...groups.entries()].sort((a, b) => a[0].localeCompare(b[0]));
}

/**
 * Display label for a sub-group key within a section.
 *
 * Most keys render verbatim; the `_none` sentinel — used for items missing the
 * grouped field — is translated into a field-appropriate placeholder
 * ("Unassigned", "No sprint", "Untyped", "(no milestone)") so the bucket reads
 * naturally instead of as a bare sentinel.
 *
 * @param key - The raw group key (possibly the `_none` sentinel).
 * @param groupBy - The active grouping field, which picks the placeholder.
 * @returns The display label for that group.
 */
function groupLabel(key: string, groupBy: GroupBy): string {
  if (key !== "_none") return key;
  if (groupBy === "assignee") return "Unassigned";
  if (groupBy === "sprint") return "No sprint";
  if (groupBy === "type") return "Untyped";
  if (groupBy === "milestone") return "(no milestone)";
  return key;
}

const isGrouped = (opts: StandupOptions): boolean => opts.groupBy !== "status";

// ---------------------------------------------------------------------------
// Plain-text / mrkdwn / markdown message (fallback + dry-run preview)
// ---------------------------------------------------------------------------

function bold(text: string, format: Format): string {
  if (format === "slack") return `*${text}*`;
  if (format === "markdown") return `**${text}**`;
  return text;
}

function italic(text: string, format: Format): string {
  if (format === "slack") return `_${text}_`;
  if (format === "markdown") return `_${text}_`;
  return text;
}

/**
 * Append one standup section to the rendered line buffer.
 *
 * Emits the section header (emoji + title + item count) in the active format
 * (markdown heading or mrkdwn bold), an empty-state note when the section has no
 * items, and the items themselves — flat, or nested under sub-group labels when
 * grouping is on. Pushes onto `lines` in place; returns nothing.
 *
 * @param lines - The output line buffer being assembled.
 * @param def - The section definition (title, emoji, items, empty note).
 * @param opts - The resolved standup options (format, grouping, labels).
 */
function renderSection(lines: string[], def: SectionDef, opts: StandupOptions): void {
  const count = `(${def.items.length})`;
  if (opts.format === "markdown") {
    lines.push(`## ${def.emoji} ${def.title} ${count}`);
  } else {
    lines.push(`${def.emoji} ${bold(def.title, opts.format)} ${count}`);
  }
  if (def.items.length === 0) {
    if (def.emptyNote) {
      const bullet = opts.format === "markdown" ? "- " : "• ";
      lines.push(`${bullet}${italic(def.emptyNote, opts.format)}`);
    }
    return;
  }
  if (isGrouped(opts)) {
    for (const [key, group] of groupItems(def.items, opts.groupBy)) {
      const name = trackerText(groupLabel(key, opts.groupBy), opts.format);
      if (opts.format === "markdown") lines.push(`- ${bold(name, opts.format)}`);
      else lines.push(`  ${bold(name, opts.format)}`);
      for (const item of group) {
        const bullet = opts.format === "markdown" ? "  - " : "    • ";
        lines.push(`${bullet}${itemLine(item, opts, def.withPriority)}`);
      }
    }
  } else {
    const bullet = opts.format === "markdown" ? "- " : "• ";
    for (const item of def.items) lines.push(`${bullet}${itemLine(item, opts, def.withPriority)}`);
  }
}

/**
 * Render the standup as a single text blob for the chosen non-Block-Kit
 * format. `slack` is mrkdwn with the texts of the tracker escaped;
 * `plain` drops emphasis punctuation; `markdown` uses `#`/`**`/`-`.
 */
export function buildTextMessage(data: StandupData, opts: StandupOptions): string {
  const lines: string[] = [];
  const dateStr = todayISO();

  if (opts.channel) {
    lines.push(opts.format === "markdown" ? `> Channel: ${opts.channel}` : `> Channel: ${opts.channel}`);
  }
  const title = `📊 ${bold("pm standup", opts.format)} — ${dateStr}`;
  lines.push(opts.format === "markdown" ? `# 📊 pm standup — ${dateStr}` : title);
  lines.push("");

  const sections = resolveSections(data, opts);
  if (opts.compact) {
    // Compact: one line per non-empty section, no per-item bullets / grouping.
    for (const def of sections) {
      const line = compactSectionLine(def, opts);
      if (line) lines.push(line);
    }
  } else {
    sections.forEach((def, idx) => {
      if (idx > 0) lines.push("");
      renderSection(lines, def, opts);
    });
  }

  // Trend footer (from `--compare`): a single directional summary line.
  if (opts.trend && opts.trend.length > 0) {
    const trendLine = renderTrendLine(opts.trend);
    if (trendLine) {
      lines.push("");
      lines.push(opts.format === "markdown" ? `_${trendLine}_` : trendLine);
    }
  }

  // History footer (from `--compare <dir>` with 2+ snapshots): per-section
  // count sequences across snapshots, ending at the current standup.
  if (opts.history && opts.history.length >= 2) {
    const historyLine = renderHistoryLine(opts.history, currentCounts(data));
    if (historyLine) {
      if (!(opts.trend && opts.trend.length > 0)) lines.push("");
      lines.push(opts.format === "markdown" ? `_${historyLine}_` : historyLine);
    }
  }

  if (data.decisions) lines.push("", renderDecisionRequests(data.decisions, opts.format === "plain" ? "plain" : "slack"));
  return lines.join("\n");
}

// ---------------------------------------------------------------------------
// Block Kit rendering
// ---------------------------------------------------------------------------

/**
 * One entry in a Slack Block Kit `blocks` array.
 *
 * This is the public, open contract: every block carries a `type`, and the
 * index signature accepts any Block Kit shape Slack supports (for example
 * `actions`), so consumer code built on it keeps compiling. The interfaces
 * below extend it with the exact shapes this package emits (header, section,
 * context, divider).
 */
export interface SlackBlock {
  type: string;
  [key: string]: unknown;
}

/** Plain-text object Slack requires on a `header` block. */
export interface SlackPlainText {
  type: "plain_text";
  text: string;
  emoji?: boolean;
}

/** Mrkdwn text object used by section and context blocks. */
export interface SlackMrkdwn {
  type: "mrkdwn";
  text: string;
}

/** Slack Block Kit header. `text` is plain_text and capped at 150 characters. */
export interface SlackHeaderBlock extends SlackBlock {
  type: "header";
  text: SlackPlainText;
}

/** Slack Block Kit section. `text` is mrkdwn and capped at 3000 characters. */
export interface SlackSectionBlock extends SlackBlock {
  type: "section";
  text: SlackMrkdwn;
}

/** Slack Block Kit context row of mrkdwn elements. */
export interface SlackContextBlock extends SlackBlock {
  type: "context";
  elements: SlackMrkdwn[];
}

/** A horizontal rule between sections in Block Kit; it carries no text of its own. */
export interface SlackDividerBlock extends SlackBlock {
  type: "divider";
}


/**
 * JSON body posted to a Slack incoming webhook.
 *
 * `text` is the notification fallback; `blocks` is the Block Kit payload;
 * `mrkdwn` asks Slack to interpret the fallback as mrkdwn.
 */
export interface SlackPostPayload extends Record<string, unknown> {
  text: string;
  blocks: SlackBlock[];
  mrkdwn: boolean;
}

/** Writes items as a bullet list in Slack markup, `_none_` when there are none, each group under a bold heading when grouped. */
function mrkdwnList(items: PmItem[], opts: StandupOptions, withPriority = false): string {
  if (items.length === 0) return "_none_";
  if (isGrouped(opts)) {
    const parts: string[] = [];
    for (const [key, group] of groupItems(items, opts.groupBy)) {
      const name = trackerText(groupLabel(key, opts.groupBy), opts.format);
      parts.push(`*${name}*`);
      for (const item of group) parts.push(`• ${itemLine(item, opts, withPriority)}`);
    }
    return parts.join("\n");
  }
  return items.map((item) => `• ${itemLine(item, opts, withPriority)}`).join("\n");
}

/**
 * Build a Slack Block Kit `blocks` array: a header, a section per selected
 * standup bucket and a context footer. Returns the blocks plus a plain-text
 * `fallback` Slack renders in notifications and old clients.
 *
 * Block Kit schema choices: a single `header` block (plain_text, capped at
 * Slack's 150-char limit), one `section`/`mrkdwn` block per bucket (Slack
 * caps section text at 3000 chars — long buckets are truncated with an
 * ellipsis to stay valid), a `divider`, then a `context` footer summarizing
 * counts / window / grouping.
 */
export function buildBlockKit(data: StandupData, chosen: StandupOptions): { blocks: SlackBlock[]; fallback: string } {
  // Slack reads the blocks as markup, whatever format the preview or the export has.
  const opts: StandupOptions = { ...chosen, format: "blockkit" };
  const blocks: SlackBlock[] = [];
  const dateStr = todayISO();

  /** Clip at a complete code point within the UTF-16 budget, reserving the ellipsis. */
  const truncate = (text: string, max: number): string => {
    if (text.length <= max) return text;
    let end = 0;
    for (const point of text) {
      if (end + point.length > max - 1) break;
      end += point.length;
    }
    // A cut can go through an escaped character such as &lt;, which must not show up in halves.
    return text.slice(0, end).replace(/&[a-z]*$/, "") + "…";
  };

  blocks.push({
    type: "header",
    text: { type: "plain_text", text: truncate(`📊 pm standup — ${dateStr}`, 150), emoji: true },
  });

  if (opts.channel) {
    blocks.push({
      type: "context",
      elements: [{ type: "mrkdwn", text: `Channel: ${opts.channel}` }],
    });
  }

  for (const def of resolveSections(data, opts)) {
    if (opts.compact) {
      // Compact: collapse all non-empty sections into a single section block,
      // one summary line each (titles only), to minimize block count.
      const lines = resolveSections(data, opts)
        .map((d) => compactSectionLine(d, opts))
        .filter(Boolean);
      if (lines.length > 0) {
        blocks.push({
          type: "section",
          text: { type: "mrkdwn", text: truncate(lines.join("\n"), 3000) },
        });
      }
      break;
    }
    blocks.push({
      type: "section",
      text: {
        type: "mrkdwn",
        text: truncate(
          `${def.emoji} *${def.title}* (${def.items.length})\n${mrkdwnList(def.items, opts, def.withPriority)}`,
          3000
        ),
      },
    });
  }

  blocks.push({ type: "divider" });
  const groupNote: Record<GroupBy, string | null> = {
    status: null,
    assignee: "grouped by assignee",
    sprint: "grouped by sprint",
    type: "grouped by type",
    milestone: "grouped by milestone",
  };
  const footerBits = [
    `${data.total} item(s) total`,
    opts.since ? `since ${opts.since}` : null,
    groupNote[opts.groupBy],
  ].filter(Boolean);
  const footerElements: SlackMrkdwn[] = [
    { type: "mrkdwn", text: `🤖 pm-slack-standup · ${footerBits.join(" · ")}` },
  ];
  // Trend footer (from `--compare`): a second context element so the
  // directional summary stays visually distinct from the meta line.
  if (opts.trend && opts.trend.length > 0) {
    const trendLine = renderTrendLine(opts.trend);
    if (trendLine) footerElements.push({ type: "mrkdwn", text: trendLine });
  }
  // History footer (from `--compare <dir>`): per-section count sequences
  // across snapshots, ending at the current standup.
  if (opts.history && opts.history.length >= 2) {
    const historyLine = renderHistoryLine(opts.history, currentCounts(data));
    if (historyLine) footerElements.push({ type: "mrkdwn", text: historyLine });
  }
  blocks.push({
    type: "context",
    elements: footerElements,
  });

  if (data.decisions) {
    // Plain-text blocks avoid treating declaration text as Slack formatting or mentions.
    // Split only on line boundaries: a fixed code-point cut can divide an evidence,
    // acknowledgment, or Acknowledge URL across two blocks. Declaration bounds keep
    // each rendered line under this UTF-16 budget, which is also under Slack's 3000-unit cap.
    const decisionBlockLimit = 2400;
    const chunks: string[] = [];
    let current = "";
    for (const line of renderDecisionRequests(data.decisions, "plain").split("\n")) {
      const next = current === "" ? line : `${current}\n${line}`;
      if (current !== "" && next.length > decisionBlockLimit) {
        chunks.push(current);
        current = line;
      } else {
        current = next;
      }
    }
    chunks.push(current);
    for (const chunk of chunks) {
      blocks.push({ type: "section", text: { type: "plain_text", text: chunk, emoji: false } });
    }
  }

  // Plain-text fallback mirrors the slack-mrkdwn text message.
  const fallback = buildTextMessage(data, { ...opts, format: "slack" });
  return { blocks, fallback };
}

/**
 * Render the standup in whichever `--format` was selected, as the string the
 * command prints (dry-run) or the exporter writes. `blockkit` returns the
 * pretty-printed `{ blocks }` JSON; everything else returns text.
 */
export function renderStandup(data: StandupData, opts: StandupOptions): string {
  if (opts.format === "blockkit") {
    const { blocks } = buildBlockKit(data, opts);
    return JSON.stringify({ blocks }, null, 2);
  }
  return buildTextMessage(data, opts);
}

// ---------------------------------------------------------------------------
// Slack transport
// ---------------------------------------------------------------------------

/**
 * Post the actual JSON payload to the webhook's host, port, and request path.
 * Slack's status decides the result: a connection dropped or timed out after a
 * 2xx status still posted the message; after an error status it rejects.
 */
function postToSlack(webhookUrl: string, payload: Record<string, unknown>): Promise<void> {
  return new Promise((resolvePromise, reject) => {
    const body = JSON.stringify(payload);
    const url = new URL(webhookUrl);

    const options = {
      hostname: url.hostname,
      port: url.port,
      path: url.pathname + url.search,
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Content-Length": Buffer.byteLength(body),
      },
    };

    /** Settles by Slack's status; set as soon as that status has arrived. */
    let finish: (() => void) | undefined;
    const req = https.request(options, (res) => {
      const chunks: Buffer[] = [];
      finish = () => {
        if (res.statusCode && res.statusCode >= 200 && res.statusCode < 300) {
          resolvePromise();
        } else {
          // Node assigns the parsed numeric status before this client callback.
          // Decode once: a character can be split between two network packets.
          reject(new Error(`Slack webhook returned HTTP ${res.statusCode}: ${Buffer.concat(chunks).toString("utf8")}`));
        }
      };
      res.on("data", (chunk: Buffer) => chunks.push(chunk));
      res.on("error", finish);
      res.on("end", finish);
    });

    // Node can report a failure here before the response reports it.
    req.on("error", (err: Error) => finish ? finish() : reject(new Error(`Slack webhook request failed: ${err.message}`)));
    req.setTimeout(10_000, () => req.destroy(new Error("Slack webhook request timed out after 10s")));
    req.write(body);
    req.end();
  });
}

/** One resolved post target: the webhook URL to POST to + the channel name. */
export interface PostTarget {
  webhookUrl: string;
  /** Channel name shown in the message (may differ per target). */
  channel?: string;
}

/** The outcome for one target. A failed post is recorded here with the error's message while the remaining targets are still tried. */
export interface PostResultEntry {
  channel?: string;
  ok: boolean;
  error?: string;
}

/** A poster sends one Slack webhook payload. Injectable for testing. */
export type Poster = (webhookUrl: string, payload: Record<string, unknown>) => Promise<void>;

/**
 * Resolve the ordered list of post targets from `--webhook`/env + `--channel`
 * + `--channels`. Each `--channels` token is either a `#name` (posted to the
 * base webhook, just changing the displayed channel) or a full webhook URL
 * (posted to that URL). When no `--channels` is given, a single target using
 * the base webhook + `--channel` is returned. De-dupes (webhook,channel) pairs.
 */
export function resolvePostTargets(
  baseWebhook: string,
  baseChannel: string | undefined,
  channels: string[]
): PostTarget[] {
  if (channels.length === 0) {
    return [{ webhookUrl: baseWebhook, channel: baseChannel }];
  }
  const out: PostTarget[] = [];
  const seen = new Set<string>();
  for (const token of channels) {
    const target: PostTarget = isWebhookUrl(token)
      ? { webhookUrl: token, channel: baseChannel }
      : { webhookUrl: baseWebhook, channel: token };
    const dedupeKey = `${target.webhookUrl}\u0000${target.channel ?? ""}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);
    out.push(target);
  }
  return out;
}

/**
 * Post the standup to every resolved target, re-rendering per target so each
 * channel's message shows its own channel name. Returns a per-target result;
 * never throws — the caller decides how to treat failures (e.g. fallback to
 * stdout). The `poster` is injectable so this is testable without a network.
 */
export async function postStandupTargets(
  targets: PostTarget[],
  data: StandupData,
  baseOpts: StandupOptions,
  poster: Poster
): Promise<PostResultEntry[]> {
  const results: PostResultEntry[] = [];
  for (const target of targets) {
    const opts: StandupOptions = { ...baseOpts, channel: target.channel };
    const { blocks, fallback } = buildBlockKit(data, opts);
    try {
      await poster(target.webhookUrl, { text: fallback, blocks, mrkdwn: true });
      results.push({ channel: target.channel, ok: true });
    } catch (err: unknown) {
      results.push({
        channel: target.channel,
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }
  return results;
}

// ---------------------------------------------------------------------------
// Preflight credential gate
// ---------------------------------------------------------------------------

/**
 * Decide whether the `standup` invocation is actually going to *post* to Slack.
 *
 * The command has two non-posting shapes that must NOT be gated:
 *   - `--dry-run`           : build + print the message, never touches Slack.
 * Every other shape is a real post attempt (the default), including
 * `--fallback-to-stdout` — that flag only means "print instead of erroring *if
 * the network post fails*", it still REQUIRES a webhook to attempt the post.
 */
export function isPostRequested(options: Record<string, unknown>): boolean {
  return !readBoolOption(options, "dry-run");
}

/**
 * Resolve whether a *base* Slack webhook is required for this post. `--channels`
 * may carry full webhook URLs that are self-sufficient targets; but if there is
 * no `--channels` at all, or any `--channels` entry is a bare `#name`, the base
 * webhook (`--webhook` / `PM_SLACK_WEBHOOK`) is needed to actually deliver.
 */
export function needsBaseWebhook(channels: string[]): boolean {
  return channels.length === 0 || channels.some((c) => !isWebhookUrl(c));
}

/**
 * Fail-fast credential preflight for the standup *post* path.
 *
 * Fires ONLY when a Slack post is actually requested (not `--dry-run`) AND the
 * credentials needed to deliver it are missing. In that case it throws a
 * structured {@link CommandError} (USAGE / exit 2) BEFORE any pm data is read
 * or any message is rendered — a clean, actionable, non-zero abort.
 *
 * It deliberately does NOT block the legitimate non-posting shapes:
 *   - `--dry-run` (preview to stdout) is never gated.
 * This keeps the existing stdout-fallback behaviour intact while turning a
 * "we got all the way to the transport layer and then discovered there's no
 * webhook" failure into an immediate, obvious one.
 *
 * NOTE: this is invoked from the command HANDLER (not from `registerPreflight`)
 * on purpose. pm's runtime wraps `registerPreflight` overrides in a try/catch
 * and downgrades any thrown error to a non-fatal warning, so a throw there does
 * NOT abort the command. Throwing from the handler is the only reliable way to
 * fail-fast with a non-zero exit. The `registerPreflight` registration below is
 * a scoped pass-through that exists to surface the `preflight` capability.
 */
export function preflightSlackCredentials(options: Record<string, unknown>): void {
  if (!isPostRequested(options)) return;

  const webhookUrl =
    readStrOption(options, "webhook") ?? process.env["PM_SLACK_WEBHOOK"] ?? "";
  const channels = parseChannels(readStrOption(options, "channels"));

  if (!webhookUrl && needsBaseWebhook(channels)) {
    throw new CommandError(
      "Slack post requested but no webhook is configured. " +
        "Set PM_SLACK_WEBHOOK or pass --webhook <url> (or provide full webhook " +
        "URLs via --channels). To preview without posting, use --dry-run.",
      EXIT_CODE.USAGE
    );
  }
}

// ---------------------------------------------------------------------------
// Shared option resolution
// ---------------------------------------------------------------------------

/**
 * Resolve every standup option except the render `format`, which differs
 * between the command (slack|blockkit|markdown|plain) and the exporter
 * (md|json file format). Callers supply the format they want.
 */
export function resolveStandupOptions(
  options: Record<string, unknown>,
  format: Format
): {
  opts: StandupOptions;
  sinceMs: number;
} {
  const since = readStrOption(options, "since");
  const days = parseDays(readStrOption(options, "days"));
  const splitYesterday = readBoolOption(options, "yesterday");
  const opts: StandupOptions = {
    includeDecisions: readBoolOption(options, "include-decisions"),
    channel: readStrOption(options, "channel"),
    format,
    // `--yesterday` is meaningless without a Done section, so it implies
    // `--include-done` (additive: passing only `--include-done` is unchanged).
    includeDone: readBoolOption(options, "include-done") || splitYesterday,
    since,
    groupBy: parseGroupBy(readStrOption(options, "group-by")),
    sections: parseSections(readStrOption(options, "sections")),
    mentionMap: parseMentionMap(readStrOption(options, "mention-map")),
    splitYesterday,
    sectionLabels: parseSectionLabels(readStrOption(options, "section-labels")),
    upNextCount: resolveUpNextCount(
      readStrOption(options, "up-next"),
      readBoolOption(options, "all-open")
    ),
    team: parseTeam(readStrOption(options, "team")),
    includeBlockers: readBoolOption(options, "include-blockers"),
    compact: readBoolOption(options, "compact"),
  };
  // `--days` implies windowing the Done section; surface it even without
  // `--include-done` being set so the footer/window stays accurate.
  const sinceMs = resolveSinceMs(since, days);
  return { opts, sinceMs };
}

// ---------------------------------------------------------------------------
// Trend comparison: read a prior standup, compute per-section deltas
// ---------------------------------------------------------------------------

/** Extract the current per-section counts from computed standup data. */
export function currentCounts(data: StandupData): SectionCounts {
  return {
    in_progress: data.wip.length,
    blocked: data.blocked.length,
    done: data.done.length,
    up_next: data.upNext.length,
  };
}

/** A safe non-negative integer count, or undefined when not a usable number. */
function coerceCount(value: unknown): number | undefined {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) return undefined;
  return Math.floor(value);
}

/**
 * Parse per-section counts out of a prior standup JSON object. The exporter
 * (`standup export --format json`) writes a top-level `counts` object keyed
 * `wip/blocked/done/upNext`; we also accept the canonical SectionKey spellings
 * (`in_progress`/`up_next`) and a fallback of counting `sections_data`/
 * `sections` arrays. Returns the counts (every section present, missing → 0)
 * or undefined when nothing usable is found, so the caller can warn + skip.
 */
export function extractPriorCounts(parsed: unknown): SectionCounts | undefined {
  if (!parsed || typeof parsed !== "object") return undefined;
  const root = parsed as Record<string, unknown>;

  const fromCountsObject = (obj: unknown): SectionCounts | undefined => {
    if (!obj || typeof obj !== "object") return undefined;
    const c = obj as Record<string, unknown>;
    const inProg = coerceCount(c["in_progress"]) ?? coerceCount(c["wip"]);
    const blocked = coerceCount(c["blocked"]);
    const done = coerceCount(c["done"]);
    const upNext = coerceCount(c["up_next"]) ?? coerceCount(c["upNext"]);
    if (inProg === undefined && blocked === undefined && done === undefined && upNext === undefined) {
      return undefined;
    }
    return { in_progress: inProg ?? 0, blocked: blocked ?? 0, done: done ?? 0, up_next: upNext ?? 0 };
  };

  // Preferred: the exporter's top-level `counts` object.
  const fromCounts = fromCountsObject(root["counts"]);
  if (fromCounts) return fromCounts;

  // Fallback: count the per-section item arrays the exporter also writes.
  const sd = root["sections_data"] ?? root["sections"];
  if (sd && typeof sd === "object" && !Array.isArray(sd)) {
    const s = sd as Record<string, unknown>;
    const len = (k: string, alt?: string): number | undefined => {
      const v = Array.isArray(s[k]) ? (s[k] as unknown[]).length : alt && Array.isArray(s[alt]) ? (s[alt] as unknown[]).length : undefined;
      return v;
    };
    const inProg = len("in_progress", "wip");
    const blocked = len("blocked");
    const done = len("done");
    const upNext = len("up_next", "upNext");
    if (inProg !== undefined || blocked !== undefined || done !== undefined || upNext !== undefined) {
      return { in_progress: inProg ?? 0, blocked: blocked ?? 0, done: done ?? 0, up_next: upNext ?? 0 };
    }
  }
  return undefined;
}

/**
 * Read a prior standup's per-section counts from a local file at `path`.
 * Purely a local file read (no network). Any failure — missing/unreadable
 * file, invalid JSON, or a shape without recognizable counts — emits a single
 * stderr warning via `warn` and returns undefined so the caller renders the
 * standup normally WITHOUT deltas (never throws).
 */
export function readPriorCounts(
  path: string,
  warn: (msg: string) => void = (m) => console.error(m)
): SectionCounts | undefined {
  let raw: string;
  try {
    raw = readFileSync(resolve(path), "utf-8");
  } catch (err: unknown) {
    // Native resolve/readFileSync failures are always Error instances.
    const detail = (err as Error).message;
    warn(`warning: --compare '${path}' could not be read (${detail}); rendering standup without trend deltas.`);
    return undefined;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    warn(`warning: --compare '${path}' is not valid JSON; rendering standup without trend deltas.`);
    return undefined;
  }
  const counts = extractPriorCounts(parsed);
  if (!counts) {
    warn(
      `warning: --compare '${path}' has no recognizable standup counts ` +
        `(expected a 'counts' object from 'standup export --format json'); rendering standup without trend deltas.`
    );
    return undefined;
  }
  return counts;
}

/**
 * True when `path` exists and is a directory (a snapshot history directory
 * written by `standup export --history-dir`). Never throws.
 */
export function isDirectory(path: string): boolean {
  try {
    return statSync(resolve(path)).isDirectory();
  } catch {
    return false;
  }
}

/**
 * List the standup snapshot JSON files inside a history directory, oldest
 * first. Snapshot files are sorted by filename (the exporter writes
 * `standup-YYYY-MM-DD.json`, so lexicographic order IS chronological order);
 * unrelated JSON entries are ignored. Returns absolute paths.
 */
export function listSnapshotFiles(dir: string): string[] {
  const root = resolve(dir);
  let entries: string[];
  try {
    entries = readdirSync(root);
  } catch {
    return [];
  }
  return entries
    .filter((name) => /^standup-\d{4}-\d{2}-\d{2}\.json$/i.test(name))
    .sort((a, b) => a.localeCompare(b))
    .map((name) => join(root, name));
}

/**
 * Read a multi-snapshot history from a `--compare <dir>` directory. Each
 * `*.json` file is parsed with the same tolerant count extraction as a single
 * `--compare <file>`; unreadable/unrecognizable snapshots are skipped with one
 * stderr warning each. At most {@link HISTORY_MAX_SNAPSHOTS} newest snapshots
 * are kept (oldest first). Labels prefer the snapshot's own `date` field and
 * fall back to the file name. Returns an empty array when nothing is usable.
 */
export function readSnapshotHistory(
  dir: string,
  warn: (msg: string) => void = (m) => console.error(m)
): SnapshotEntry[] {
  const files = listSnapshotFiles(dir).slice(-HISTORY_MAX_SNAPSHOTS);
  const out: SnapshotEntry[] = [];
  for (const file of files) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(readFileSync(file, "utf-8"));
    } catch (err: unknown) {
      // Native readFileSync and JSON.parse failures are Error instances.
      const detail = (err as Error).message;
      warn(`warning: skipping snapshot '${file}' (${detail}).`);
      continue;
    }
    const counts = extractPriorCounts(parsed);
    if (!counts) {
      warn(`warning: skipping snapshot '${file}' (no recognizable standup counts).`);
      continue;
    }
    const date =
      parsed && typeof parsed === "object" && typeof (parsed as Record<string, unknown>)["date"] === "string"
        ? ((parsed as Record<string, unknown>)["date"] as string)
        : basename(file).replace(/\.json$/i, "");
    out.push({ label: date, counts });
  }
  return out;
}

/**
 * Build the one-line history summary shown below the trend footer when
 * `--compare` points at a snapshot directory with 2+ snapshots, e.g.
 * "History (3 snapshots → today): In Progress 2→3→1 · Done 4→6→9".
 * Sections whose counts never change across the window are still shown so the
 * line stays positionally stable. Returns "" for fewer than 2 snapshots.
 */
export function renderHistoryLine(history: SnapshotEntry[], current: SectionCounts): string {
  if (history.length < 2) return "";
  const seq = (key: SectionKey): string =>
    [...history.map((s) => s.counts[key] ?? 0), current[key] ?? 0].join("→");
  const parts = ALL_SECTIONS.map((key) => `${SECTION_META[key].title} ${seq(key)}`);
  return `History (${history.length} snapshots → now): ${parts.join(" · ")}`;
}

/**
 * Compute per-section deltas (current − prior) for every standup section.
 * A positive delta is "up", negative "down", zero "flat". The ordering
 * follows ALL_SECTIONS so output is stable.
 */
export function computeDeltas(prior: SectionCounts, current: SectionCounts): SectionDelta[] {
  return ALL_SECTIONS.map((key) => {
    const p = prior[key] ?? 0;
    const c = current[key] ?? 0;
    const delta = c - p;
    const direction: SectionDelta["direction"] = delta > 0 ? "up" : delta < 0 ? "down" : "flat";
    return { key, prior: p, current: c, delta, direction };
  });
}

/** Render one section delta as e.g. "In Progress ▲+2" / "Blocked ▼-1" / "Done →0". */
export function formatDelta(d: SectionDelta): string {
  const glyph = TREND_GLYPH[d.direction];
  const num = d.delta > 0 ? `+${d.delta}` : `${d.delta}`;
  return `${SECTION_META[d.key].title} ${glyph}${num}`;
}

/**
 * Build the one-line trend summary shown in the standup footer, e.g.
 * "Trend vs prior: In Progress ▲+2 · Blocked ▼-1 · Done →0 · Up Next →0".
 * Returns the empty string when there are no deltas to show.
 */
export function renderTrendLine(deltas: SectionDelta[]): string {
  if (deltas.length === 0) return "";
  return `Trend vs prior: ${deltas.map(formatDelta).join(" · ")}`;
}

// ---------------------------------------------------------------------------
// Extension
// ---------------------------------------------------------------------------

/**
 * Flags the `standup` command and the `standup` exporter both accept, in the
 * order both registrations already published them.
 *
 * A fresh array on every call so one registration cannot mutate the other's
 * flag objects. The two call sites are the only reason this list exists.
 *
 * @returns The shared window, grouping, and mention flags.
 */
function sharedWindowFlags(): FlagDefinition[] {
  return [
    { long: "--include-done", description: "Include recently-closed items in a Done section" },
    { long: "--since", value_name: "iso", description: "ISO date/time window; scopes the Done section to items updated since then" },
    { long: "--days", value_name: "n", description: "Relative window: scope Done to items updated in the last N days" },
    { long: "--group-by", value_name: "field", description: "Group section items by status (default) | assignee | sprint | type | milestone" },
    { long: "--up-next", value_name: "n", description: "How many open items the Up Next section shows (default 3)" },
    { long: "--all-open", description: "Show ALL open items in Up Next (no truncation); overrides --up-next" },
    { long: "--sections", value_name: "list", description: "Comma list of sections to render: in_progress,blocked,done,up_next" },
    { long: "--mention-map", value_name: "map", description: "Map pm authors to Slack handles, e.g. 'alice=@alice,bob=@bob'" },
    { long: "--yesterday", description: "Split the Done section into 'Done Yesterday' / 'Done Today' by local day (implies --include-done)" },
  ];
}

/**
 * The section-label flag, identical on the command and the exporter.
 *
 * @returns A fresh flag definition.
 */
function sectionLabelsFlag(): FlagDefinition {
  return { long: "--section-labels", value_name: "map", description: "Override section titles/emoji, e.g. 'in_progress=Rolling,blocked=🔥 On Fire'" };
}

/**
 * Presentation flags shared by the command and the exporter, in published order.
 *
 * @returns Fresh flag definitions for blocker highlighting, team filter, and compact rendering.
 */
function sharedPresentationFlags(): FlagDefinition[] {
  return [
    { long: "--include-blockers", description: "Highlight blocked rows with a 🚨 marker in every format so impediments stand out" },
    { long: "--team", value_name: "list", description: "Filter the standup to items assigned to the given members (comma list, e.g. alice,bob); items with no assignee are hidden" },
    { long: "--include-decisions", description: "Append explicitly tagged public decision requests with deadlines, alternatives and evidence" },
    { long: "--compact", description: "Render a shorter one-line-per-section standup (titles only, no per-item bullets / grouping sub-headers, empty sections omitted)" },
  ];
}

export default defineExtension({
  name: "pm-slack-standup",
  version: "2027.1.1",

  activate(api) {
    // Each host activation owns its capability decision, including old hosts
    // activated after a modern host in the same process.
    let exportStdoutViaService = false;
    const standupFlags: FlagDefinition[] = [
      { long: "--webhook", value_name: "url", description: "Slack incoming webhook URL (overrides PM_SLACK_WEBHOOK env var)" },
      { long: "--channel", value_name: "name", description: "Channel name shown in the message (e.g. #team-eng)" },
      { long: "--dry-run", description: "Build and print the message in the chosen format WITHOUT posting to Slack" },
      { long: "--format", value_name: "fmt", description: "Output format: slack (mrkdwn, default) | blockkit | blocks (Block Kit JSON) | markdown | plain" },
      ...sharedWindowFlags(),
      { long: "--channels", value_name: "list", description: "Post the same standup to multiple targets: comma list of #channel names and/or webhook URLs" },
      { long: "--fallback-to-stdout", description: "If the Slack post fails, print the rendered standup to stdout instead of exiting non-zero" },
      sectionLabelsFlag(),
      { long: "--compare", value_name: "path", description: "Show trend deltas vs a PRIOR standup JSON file, or vs a snapshot DIRECTORY (from 'standup export --history-dir') for multi-snapshot history; local read, never posts" },
      { long: "--schedule", value_name: "when", description: "Schedule the post instead of sending now: HH:MM (daily, local) or a 5-field cron expression (min hour dom mon dow); the process waits until the next fire time" },
      ...sharedPresentationFlags(),
    ];

    // Typed against the SDK's real `CommandHandlerContext` so this closure
    // is contract-checked against the same shape `registerCommand`'s `run`
    // field expects (a `CommandHandler`). It is shared by both the `standup`
    // and `slack-standup` registrations, which are both ordinary command
    // handlers, so a single context type covers every call site.
    const runStandupCommand = async (ctx: CommandHandlerContext) => {
      // Fail-fast credential gate: if a Slack post is actually requested
      // (i.e. NOT --dry-run) but no webhook is configured, abort immediately
      // with a clear, actionable, non-zero error — before reading any pm data
      // or rendering anything. The non-posting --dry-run preview path is never
      // gated, so the legitimate stdout-fallback shape keeps working.
      preflightSlackCredentials(ctx.options);

      const webhookUrl =
        readStrOption(ctx.options, "webhook") ?? process.env["PM_SLACK_WEBHOOK"] ?? "";
      const dryRun = readBoolOption(ctx.options, "dry-run");
      const { opts, sinceMs } = resolveStandupOptions(
        ctx.options,
        parseFormat(readStrOption(ctx.options, "format"))
      );

      // `--schedule`: defer the actual post to the next computed fire time
      // (HH:MM daily, or a 5-field cron expression). In `--dry-run` we just
      // report the resolved schedule without waiting. Otherwise the process
      // waits until the fire time, then posts normally below.
      //
      // IMPORTANT: for non-dry-run schedules the wait happens BEFORE the pm
      // data is fetched/built, so the posted standup reflects state at the
      // fire time rather than the (potentially stale) snapshot from when the
      // command was started. A command started at 08:00 for 09:30 thus posts
      // the 09:30 standup, not the 08:00 one.
      const scheduleSpec = parseSchedule(readStrOption(ctx.options, "schedule"));
      let scheduledAt: string | undefined;
      if (scheduleSpec) {
        const fireAt = nextFireTime(scheduleSpec, Date.now());
        scheduledAt = new Date(fireAt).toISOString();
        if (dryRun) {
          console.error(`Scheduled: next post at ${scheduledAt} (${scheduleSpec.raw}); --dry-run, not waiting.`);
        } else {
          const waitMs = Math.max(0, fireAt - Date.now());
          console.error(
            `Scheduled: posting at ${scheduledAt} (${scheduleSpec.raw}); waiting ${Math.round(waitMs / 1000)}s...`
          );
          // Node's setTimeout clamps delays larger than 2^31-1 ms (~24.8
          // days) to 1 ms, which would fire immediately for sparse cron
          // expressions. Sleep in <= 24-day chunks to stay under the limit.
          const MAX_CHUNK_MS = 24 * 86_400_000;
          let remaining = waitMs;
          while (remaining > 0) {
            const chunk = Math.min(remaining, MAX_CHUNK_MS);
            await new Promise<void>((res) => {
              setTimeout(res, chunk);
            });
            remaining -= chunk;
          }
        }
      }

      // Fetch and bucket the standup AFTER any schedule wait, so a scheduled
      // (non-dry-run) post reflects the current pm state at fire time.
      const items = await readSdkStandupItems(ctx);
      Object.assign(opts, { statusRegistry: await readStandupStatusRegistry(ctx.pm_root) });
      const data = buildStandupData(items, opts, sinceMs);

      // `--compare <path>`: read a PRIOR standup JSON and attach per-section
      // trend deltas. Pure local file read; a missing/malformed/wrong-shape
      // file warns to stderr and leaves `opts.trend` unset (normal render).
      // When <path> is a DIRECTORY (a snapshot history written by
      // `standup export --history-dir`), the newest snapshot provides the
      // trend baseline and the full window renders a multi-snapshot history
      // line (count sequences per section).
      const comparePath = readStrOption(ctx.options, "compare");
      if (comparePath) {
        if (isDirectory(comparePath)) {
          const history = readSnapshotHistory(comparePath);
          if (history.length === 0) {
            console.error(
              `warning: --compare '${comparePath}' is a directory with no usable standup snapshots; rendering standup without trend deltas.`
            );
          } else {
            opts.trend = computeDeltas(history[history.length - 1].counts, currentCounts(data));
            if (history.length >= 2) opts.history = history;
          }
        } else {
          const prior = readPriorCounts(comparePath);
          if (prior) opts.trend = computeDeltas(prior, currentCounts(data));
        }
      }

      if (dryRun) {
        // No network call happens on this path.
        const rendered = renderStandup(data, opts);
        console.error(`--- DRY RUN (${opts.format}, message not posted) ---`);
        process.stdout.write(rendered + "\n");
        console.error("--- END ---");
        const { blocks, fallback } = buildBlockKit(data, opts);
        return {
          dryRun: true,
          format: opts.format,
          rendered,
          blocks,
          fallback,
          scheduledAt,
          wip: data.wip.length,
          blocked: data.blocked.length,
          done: data.done.length,
          upNext: data.upNext.length,
        };
      }

      const channels = parseChannels(readStrOption(ctx.options, "channels"));
      const fallbackToStdout = readBoolOption(ctx.options, "fallback-to-stdout");

      // Defense-in-depth: the credential preflight above already aborted any
      // post with a missing base webhook. Re-assert here so this branch is
      // never reached with an unusable webhook even if the gate is bypassed.
      if (!webhookUrl && needsBaseWebhook(channels)) {
        throw new CommandError(
          "Slack post requested but no webhook is configured. " +
            "Set PM_SLACK_WEBHOOK or pass --webhook <url>, " +
            "or use --dry-run to preview the message without posting.",
          EXIT_CODE.USAGE
        );
      }

      const targets = resolvePostTargets(webhookUrl, opts.channel, channels);
      const results = await postStandupTargets(targets, data, opts, postToSlack);
      const failures = results.filter((r) => !r.ok);

      if (failures.length > 0 && fallbackToStdout) {
        // Print the rendered standup so the work isn't lost on a transport
        // failure. We exit 0 here: stdout delivery is the requested fallback.
        for (const f of failures) {
          console.error(
            `Slack post to ${f.channel ?? "(default channel)"} failed: ${f.error} — falling back to stdout.`
          );
        }
        const rendered = renderStandup(data, opts);
        process.stdout.write(rendered + "\n");
        return {
          posted: results.some((r) => r.ok),
          fallbackToStdout: true,
          results,
          scheduledAt,
          wip: data.wip.length,
          blocked: data.blocked.length,
          done: data.done.length,
          upNext: data.upNext.length,
        };
      }

      if (failures.length > 0) {
        throw new CommandError(
          `Slack post failed for ${failures.length} of ${targets.length} target(s): ` +
            failures.map((f) => `${f.channel ?? "(default)"}: ${f.error}`).join("; "),
          EXIT_CODE.GENERIC_FAILURE
        );
      }

      return {
        posted: true,
        channel: opts.channel,
        channels: targets.length > 1 ? targets.map((t) => t.channel) : undefined,
        scheduledAt,
        wip: data.wip.length,
        blocked: data.blocked.length,
        done: data.done.length,
        upNext: data.upNext.length,
      };
    };

    api.registerCommand({
      name: "standup",
      description: "Post pm context as a rich Slack standup (Block Kit) message",
      intent: "Share current work status (in-progress, blocked, up-next, done) to a Slack channel via webhook",
      examples: [
        "pm standup --webhook https://hooks.slack.com/services/...",
        "pm standup --channel '#team-eng' --dry-run",
        "pm standup --dry-run --format blockkit",
        "pm standup --dry-run --format markdown --include-done --days 7",
        "pm standup --group-by assignee --mention-map 'alice=@alice.s,bob=@bob'",
        "pm standup --group-by sprint --sections in_progress,blocked",
        "pm standup --dry-run --group-by milestone",
        "pm standup --dry-run --up-next 5",
        "pm standup --dry-run --all-open",
        "pm standup --dry-run --yesterday --format plain",
        "pm standup --channels '#team-eng,#standups' --dry-run",
        "pm standup --section-labels 'in_progress=Rolling,blocked=🔥 On Fire' --dry-run",
        "pm standup --dry-run --compare standup.json",
        "pm standup --dry-run --compare .standup-history",
        "pm standup --dry-run --team alice,bob --compact",
        "pm standup --dry-run --include-blockers --format blockkit",
        "pm standup --schedule 09:30 --channel '#team-eng'",
        "PM_SLACK_WEBHOOK=https://... pm standup --channel '#standups'",
      ],
      flags: standupFlags,
      run: runStandupCommand,
    });

    api.registerCommand({
      name: "standup progress",
      description: "Report revision-cited evidence gains separately from activity",
      intent: "Read recorded tests, explicit criterion acceptance and readiness evidence without running tests or assigning approval",
      arguments: [{ name: "item", required: true, description: "Tracker item id" }],
      examples: ["pm standup progress item-id --json", "pm standup progress item-id --after TOKEN --events 20"],
      flags: [
        { long: "--after", value_name: "token", description: "Previous next token for this item; omit to replay from birth" },
        { long: "--events", value_name: "count", description: "History events per page (1..500, default 100)" },
        { long: "--output-bytes", value_name: "bytes", description: "JSON projection budget (1024..32768, default 8192)" },
      ],
      /** Acquire the host SDK only after validating bounded command inputs. */
      async run(ctx: CommandHandlerContext) {
        return readProgressDeltas(ctx, String(ctx.args[0] ?? ""), {
          after: ctx.options.after,
          events: ctx.options.events,
          outputBytes: ctx.options.outputBytes ?? ctx.options["output-bytes"],
        } as ProgressOptions);
      },
    });

    api.registerCommand({
      name: "standup variance",
      description: "Compare selected prior commitments with linked outcomes and scope changes",
      intent: "Read bounded revision-cited commitment receipts without inferring failure from missing captures",
      arguments: [{ name: "source", required: true, description: "Plan or standup item carrying explicit commitment comments" }],
      examples: ["pm standup variance plan-id --revision 3 --json", "pm standup variance plan-id --revision 3 --keys build,docs"],
      flags: [
        { long: "--revision", value_name: "version", description: "Required explicit source history version" },
        { long: "--keys", value_name: "list", description: "Up to twenty comma-separated commitment keys; absent captures remain unsupported" },
        { long: "--output-bytes", value_name: "bytes", description: "JSON projection budget (1024..32768, default 16384)" },
      ],
      /** Adapt CLI spellings before the shared schema validates the entire boundary. */
      async run(ctx: CommandHandlerContext) {
        return readCommitmentVariance(ctx, {
          source: { id: ctx.args[0], revision: commitmentCliNumber(ctx.options.revision) },
          keys: typeof ctx.options.keys === "string" ? ctx.options.keys.split(",") : ctx.options.keys,
          outputBytes: commitmentCliNumber(ctx.options.outputBytes ?? ctx.options["output-bytes"]),
        } as CommitmentVarianceInput);
      },
    });

    api.registerCommand({
      name: "standup decisions",
      description: "Read declared public decision requests as compact TOON or JSON",
      intent: "Present active human or agent requests with public alternatives, deadlines and acknowledgment links without posting or writing",
      examples: ["pm standup decisions", "pm standup decisions --json --limit 3"],
      flags: [
        { long: "--limit", value_name: "count", description: "Maximum requests (1..10, default 10); omissions are disclosed" },
        { long: "--output-bytes", value_name: "bytes", description: "Compact JSON projection budget (512..32768, default 8192); whole rows only" },
      ],
      /** Read a complete tracker through the existing canonical reader; no git is required. */
      async run(ctx: CommandHandlerContext) {
        const options = {
          limit: Number(readStrOption(ctx.options, "limit") ?? 10),
          outputBytes: Number(readStrOption(ctx.options, "output-bytes") ?? 8192),
        };
        collectDecisionRequests([], options);
        const items = await readSdkStandupItems(ctx);
        return collectDecisionRequests(items, { ...options, statusRegistry: await readStandupStatusRegistry(ctx.pm_root) });
      },
    });

    // -----------------------------------------------------------------------
    // Cursor-complete reporting windows: `pm standup window`.
    //
    // Builds the standup from a certified event boundary (the retained opaque
    // mutation-event cursor plus per-stream history coverage in the
    // `--cursor-file` state file) and retains the exact next boundary after
    // the packet is rendered, so crashes re-produce the same packet and late
    // or backdated appends land in the next admitted window instead of being
    // skipped. Output is the compact TOON/JSON packet the host renders; it
    // never posts and needs no git repository.
    // -----------------------------------------------------------------------
    const windowFlags: FlagDefinition[] = [
      { long: "--cursor-file", value_name: "path", description: "State file holding the retained boundary; required, created on first admission" },
      { long: "--no-advance", description: "Render the window packet WITHOUT retaining the next boundary (a restart reproduces the same packet)" },
      { long: "--max-events", value_name: "n", description: "Window safety cap (1..1000000, default 10000); an over-cap window is reported incomplete and not admitted" },
      { long: "--output", value_name: "file", description: "Atomically write the packet JSON before admitting the boundary; without output the command previews" },
    ];

    /**
     * Map one item to the compact packet row shape agents consume.
     *
     * @param item - The certified corpus item.
     * @returns The id/title/status row for a packet section.
     */
    const windowRow = (item: PmItem): StandupWindowItemRow => ({ id: item.id, title: item.title, status: item.status });

    const runStandupWindowCommand = async (ctx: CommandHandlerContext) => {
      const cursorFile = readStrOption(ctx.options, "cursor-file");
      if (cursorFile === undefined) {
        refuseStandupWindow("window_cursor_file_missing", "no --cursor-file was supplied.");
      }
      const rawMaxEvents = ctx.options.maxEvents;
      if (rawMaxEvents !== undefined && typeof rawMaxEvents !== "string") {
        refuseStandupWindow("window_max_events_invalid", "--max-events must be an integer string.");
      }
      const maxEvents = parseStandupWindowMaxEvents(rawMaxEvents);
      const outputPath = readStrOption(ctx.options, "output");
      const noAdvance = readBoolOption(ctx.options, "no-advance") || outputPath === undefined;
      const cursorFilePath = resolve(cursorFile);
      if (outputPath !== undefined && resolve(outputPath) === cursorFilePath) {
        refuseStandupWindow("window_output_conflict", "packet output would overwrite the retained boundary.");
      }
      const snapshot = readStandupWindowBoundary(cursorFilePath);
      const { scan, allPagesRead } = await readVerifiedStandupWindowJournal(ctx.pm_root, snapshot.boundary, maxEvents);
      // Read the corpus after the scan: a mutation in between lands in a later window instead of being admitted stale.
      const items = await readSdkStandupCorpus(ctx);
      const touchedIds = new Set(scan.windowEvents.map((event) => event.item_id));
      const settings = await readSettings(ctx.pm_root);
      const readHistory = await prepareVerifiedStandupHistory(ctx.pm_root, settings);
      for (const item of items) {
        // A complete scan must not silently omit a live item with missing history.
        if (touchedIds.has(item.id) || (allPagesRead && !scan.maxOffsets.has(item.id))) await readHistory(item.id);
      }

      const registry = resolveRuntimeStatusRegistry(settings.schema);
      const corpusIds = new Set(items.map((item) => item.id));
      const regressedStreams = standupWindowCoverageRegressions(snapshot.boundary, scan);
      const unknownStreams = standupWindowUnknownStreams(scan.windowEvents, corpusIds);
      const deletedStreams = standupWindowDeletedStreams(scan.windowEvents, corpusIds);
      const incompleteReasons: string[] = [];
      incompleteReasons.push(...standupWindowScanIncompleteReasons(scan));
      if (!standupWindowHasCursorCoverage(snapshot.boundary)) incompleteReasons.push("cursor_coverage_missing");
      if (regressedStreams.length > 0) incompleteReasons.push("history_regression");
      if (unknownStreams.length > 0) incompleteReasons.push("unknown_event_stream");

      const data = buildStandupData(items.filter((item) => touchedIds.has(item.id)), {
        format: "plain",
        includeDone: true,
        groupBy: "status",
        sections: [...ALL_SECTIONS],
        mentionMap: {},
        splitYesterday: false,
        sectionLabels: {},
        // A window lists every touched open item; the daily top-N cap would drop work silently.
        upNextCount: Infinity,
        statusRegistry: registry,
      }, NaN);
      const sections = {
        in_progress: data.wip.map(windowRow),
        blocked: data.blocked.map(windowRow),
        done: data.done.map(windowRow),
        up_next: data.upNext.map(windowRow),
      };
      // Every touched corpus item is a section row or is named here (canceled items, declared requests).
      const listed = new Set(Object.values(sections).flatMap((rows) => rows.map((row) => row.id)));
      const unsectionedStreams = [...touchedIds].filter((id) => corpusIds.has(id) && !listed.has(id)).sort();

      const shouldAdmit = !noAdvance && scan.windowEvents.length > 0 && incompleteReasons.length === 0;
      const assemble = (packetAdmitted: boolean, reasons: readonly string[]): StandupWindowPacket =>
        buildStandupWindowPacket({
          boundaryBefore: snapshot.boundary === null ? null : snapshot.boundary.cursor,
          scan,
          sections,
          incompleteReasons: reasons,
          unknownStreams,
          deletedStreams,
          unsectionedStreams,
          regressedStreams,
          admitted: packetAdmitted,
        });
      const packet = assemble(shouldAdmit, incompleteReasons);

      /**
       * Write the packet file durably (best-effort directory creation, exact bytes).
       *
       * @param target - The resolved --output path.
       * @param content - The packet bytes to write.
       */
      const writePacketFile = async (target: string, content: StandupWindowPacket): Promise<void> => {
        try {
          mkdirSync(dirname(target), { recursive: true });
          await writeFileAtomic(target, `${JSON.stringify(content, null, 2)}\n`);
        } catch (err: unknown) {
          throw writeError(target, err, "standup window");
        }
      };

      // Durable delivery: with --output the packet is on disk BEFORE the
      // boundary is admitted, so a crash at any point either re-produces this
      // packet (boundary not yet admitted) or the packet is already durable —
      // a window is never skipped.
      const deliver = outputPath === undefined ? undefined : () => writePacketFile(resolve(outputPath), packet);
      const lock = { pmRoot: ctx.pm_root, owner: `standup-window:${process.pid}`, waitMs: 250 };
      if (!shouldAdmit && deliver && !await withStandupWindowBoundaryLock(cursorFilePath, snapshot, lock, deliver)) {
        return assemble(false, [...incompleteReasons, "window_contended"]);
      }

      if (shouldAdmit && scan.lastEvent !== null) {
        const admission = await admitStandupWindowBoundary(cursorFilePath, snapshot, {
          cursor: scan.nextCursor,
          last_ts: scan.lastEvent.ts,
          last_stream_id: scan.lastEvent.stream_id,
          last_stream_offset: scan.lastEvent.stream_offset,
          covered_streams: scan.maxOffsets,
          admitted_events: scan.totalEvents,
          admitted_at: new Date().toISOString(),
        }, lock, deliver);
        if (!admission.admitted) {
          incompleteReasons.push("window_contended");
          const contended = assemble(false, incompleteReasons);
          return contended;
        }
      }
      return packet;
    };

    api.registerCommand({
      name: "standup window",
      description: "Build a cursor-complete standup window from the retained event boundary and admit the exact next boundary",
      intent: "Report every mutation appended since the last admitted standup so crashes and late appends never skip work between windows",
      examples: [
        "pm standup window --cursor-file .standup-window.json",
        "pm standup window --cursor-file .standup-window.json --json",
        "pm standup window --cursor-file .standup-window.json --no-advance",
        "pm standup window --cursor-file .standup-window.json --output window.json",
      ],
      flags: windowFlags,
      run: runStandupWindowCommand,
    });

    api.registerCommand({
      name: "slack-standup",
      description: "Alias for `pm standup` (same behavior and flags)",
      intent: "Run the standup workflow using a package-name-aligned command path for agent discoverability",
      examples: [
        "pm slack-standup --dry-run",
        "pm slack-standup --channel '#team-eng' --include-done",
      ],
      flags: standupFlags,
      run: runStandupCommand,
    });

    // -----------------------------------------------------------------------
    // Scoped preflight registration.
    //
    // The authoritative fail-fast credential gate lives in the `standup`
    // command handler (see preflightSlackCredentials) because pm's runtime
    // swallows errors thrown from a registerPreflight override (try/catch →
    // non-fatal warning), so a throw here would NOT abort the command. This
    // registration is therefore a scoped PASS-THROUGH: it surfaces the
    // `preflight` capability and gives the standup command a place to assert
    // credential readiness on the runtime preflight pass, while leaving the
    // runtime's preflight decision untouched (empty delta) for every other
    // command. The hard abort is enforced in the handler.
    // -----------------------------------------------------------------------
    // Scoped, not global: `registerPreflight` treats the bare-function form as
    // applying to every command, so two packages that both use it collide in
    // `pm health` even though neither guards the other's commands. Declaring the
    // owned command keeps this override off every other package's path.
    api.registerPreflight({
      // EVERY registered command path, not just `standup`. `slack-standup` is
      // registered as a full command sharing `runStandupCommand`, not as a
      // Commander alias, and both standup subcommands have their own paths. The runtime
      // matches each by its exact normalized name, so a scope naming only
      // `standup` would leave the alias and subcommands outside this override. The
      // registration is a pass-through today, so nothing misbehaves at runtime,
      // but the declared scope is this package's ownership claim as `pm health`
      // reads it, and if the override ever becomes authoritative the omitted
      // paths would silently escape its gate. The smoke test derives the
      // expected list from the real activation, so a newly registered command
      // path cannot be added without appearing here.
      commands: ["standup", "slack-standup", "standup export", "standup decisions", "standup progress", "standup variance", "standup window"],
      // Mirror the handler's contract without aborting here (the runtime
      // swallows throws from preflight). An empty delta is an explicit
      // pass-through that leaves the runtime's preflight decision untouched.
      run: () => ({}),
    });

    // -----------------------------------------------------------------------
    // Output-format service override (scoped to `standup export`).
    //
    // pm renders every extension command's RETURN VALUE to stdout as a result
    // envelope (TOON by default, JSON with --json). The exporter's stdout mode
    // must emit ONLY the exported document — `standup export --format json >
    // f.json` has to produce valid JSON for the documented `--compare`
    // round-trip. The sanctioned SDK mechanism is an `output_format` service
    // override: when the active command is `standup export` and the handler
    // result carries our raw-stdout marker, return the export string verbatim
    // (pm prints exactly that string); for every other command/result DECLINE
    // with the `{ handled: false }` decision so the host renders normally.
    //
    // Declining must NOT be done by returning `sctx.payload`. As of
    // @unbrained/pm-cli 2026.7.27 an override's bare return value IS what the
    // host renders, so echoing the payload made EVERY command in a workspace
    // with this extension installed print the whole command context (`global`,
    // `format`, `options`, …) instead of its own result. The SDK's
    // `declineServiceOverride()` returns exactly this object, but it is a
    // runtime value this extension deliberately does not depend on.
    // -----------------------------------------------------------------------
    if (typeof api.registerService === "function") {
      api.registerService("output_format", (sctx: { command?: string; payload?: unknown }) => {
        const payload = sctx?.payload as Record<string, unknown> | undefined;
        const command = (sctx?.command ?? (payload?.["command"] as string | undefined) ?? "").trim();
        if (command === "standup export") {
          const result = payload?.["result"] as Record<string, unknown> | undefined;
          if (result && result["raw_stdout"] === true && typeof result["output"] === "string") {
            return result["output"];
          }
        }
        return { handled: false };
      });
      exportStdoutViaService = true;
    }

    // -----------------------------------------------------------------------
    // Exporter: standup  →  `pm standup export`
    // Writes the standup to a file (or stdout) as Markdown or JSON. JSON emits
    // the full Block Kit payload so it can be POSTed elsewhere or archived.
    // (No collision with the `pm standup` command — different invocation.)
    // -----------------------------------------------------------------------
    const exporterFlags: FlagDefinition[] = [
      { long: "--format", value_name: "fmt", description: "Export format: md (markdown, default) | json (counts + sections + Block Kit payload)" },
      { long: "--output", value_name: "file", description: "Write the export to this file instead of stdout" },
      { long: "--history-dir", value_name: "dir", description: "Also write a dated JSON snapshot to <dir>/standup-YYYY-MM-DD.json (for 'pm standup --compare <dir>' trends)" },
      ...sharedWindowFlags(),
      { long: "--channel", value_name: "name", description: "Channel name recorded in the exported document" },
      sectionLabelsFlag(),
      ...sharedPresentationFlags(),
    ];

    api.registerExporter(
      "standup",
      async (ctx) => {
      const rawFormat = (readStrOption(ctx.options, "format") ?? "md").toLowerCase();
      // For the exporter, --format selects the file format (md|json); the text
      // rendering is always markdown. We resolve options with markdown rather
      // than routing the exporter's md|json through the command's --format
      // validator (which only knows slack|blockkit|markdown|plain).
      const fileFormat: "md" | "json" = rawFormat === "json" ? "json" : "md";
      const { opts, sinceMs } = resolveStandupOptions(ctx.options, "markdown");
      const exportOpts: StandupOptions = opts;
      const historyDir = readStrOption(ctx.options, "history-dir");

      const items = await readSdkStandupItems(ctx);
      Object.assign(opts, { statusRegistry: await readStandupStatusRegistry(ctx.pm_root) });
      const data = buildStandupData(items, exportOpts, sinceMs);
      const snapshotDate = localDayKeyOf(Date.now());

      const buildJsonSnapshot = (): string => {
        const { blocks, fallback } = buildBlockKit(data, opts);
        return JSON.stringify(
          {
            date: snapshotDate,
            channel: opts.channel,
            since: opts.since,
            groupBy: opts.groupBy,
            sections: opts.sections,
            counts: {
              wip: data.wip.length,
              blocked: data.blocked.length,
              done: data.done.length,
              upNext: data.upNext.length,
              total: data.total,
            },
            sections_data: {
              in_progress: data.wip,
              blocked: data.blocked,
              up_next: data.upNext,
              done: data.done,
            },
            decisions: data.decisions,
            slack: { text: fallback, blocks },
          },
          null,
          2
        );
      };

      const output: string = fileFormat === "json" ? buildJsonSnapshot() : buildTextMessage(data, exportOpts);

      // `--history-dir <dir>`: additionally write a dated JSON snapshot
      // (one per local day, overwritten on re-export) so `pm standup
      // --compare <dir>` can render multi-snapshot trends. Always JSON,
      // regardless of the primary --format.
      let historyFile: string | undefined;
      if (historyDir) {
        const dirAbs = resolve(historyDir);
        historyFile = join(dirAbs, `standup-${snapshotDate}.json`);
        try {
          mkdirSync(dirAbs, { recursive: true });
          writeFileSync(historyFile, (fileFormat === "json" ? output : buildJsonSnapshot()) + "\n", "utf-8");
        } catch (err: unknown) {
          throw writeError(historyFile, err);
        }
        console.error(`standup export: wrote history snapshot to ${historyFile}`);
      }

      const outputPath = readStrOption(ctx.options, "output");
      if (outputPath) {
        const absolutePath = resolve(outputPath);
        try {
          writeFileSync(absolutePath, output + "\n", "utf-8");
        } catch (err: unknown) {
          throw writeError(absolutePath, err);
        }
        console.error(`standup export: wrote ${data.total} item(s) as ${fileFormat} to ${absolutePath}`);
        return { exported: data.total, format: fileFormat, file: absolutePath, history_file: historyFile };
      }

      console.error(`standup export: rendered ${data.total} item(s) as ${fileFormat}.`);
      if (exportStdoutViaService) {
        // The scoped `output_format` service prints `output` verbatim, so
        // stdout carries ONLY the exported document (valid JSON / markdown).
        return { exported: data.total, format: fileFormat, output, history_file: historyFile, raw_stdout: true };
      }
      // Fallback for runtimes without service overrides: write the document
      // ourselves (stdout will additionally carry pm's result envelope).
      console.log(output);
      return { exported: data.total, format: fileFormat, output, history_file: historyFile };
      },
      {
        action: "standup-export",
        description: "Export the standup to a file or stdout as Markdown or JSON (counts, sections, Block Kit payload)",
        intent: "Archive a standup snapshot or feed another tool (stdout JSON is round-trip safe for --compare)",
        examples: [
          "pm standup export",
          "pm standup export --format json --output standup.json",
          "pm standup export --format json > standup.json",
          "pm standup export --include-done --days 7 --output standup.md",
          "pm standup export --format json --history-dir .standup-history",
        ],
        failure_hints: [
          "If the output path fails, ensure the parent directory exists and is writable.",
          "Run pm package doctor --project --detail deep --trace on activation failures.",
        ],
        flags: exporterFlags,
      }
    );
  },
});
