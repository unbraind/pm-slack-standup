import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import fsPromises from "node:fs/promises";
import { createRequire } from "node:module";
import { basename, dirname, join, resolve } from "node:path";
import test from "node:test";
import {
  createHistoryEntry, emptyImportedDocument, getHistoryPath, getItemPath, listMutationEvents, locateItem,
  readHistorySnapshot, readLocatedItem, sealHistoryRecord, serializeItemDocument, verifyHistoryEntries, verifyItemHistories,
} from "@unbrained/pm-cli/sdk";
import type { HistoryEntry } from "@unbrained/pm-cli/sdk";
import type { ExtensionModule } from "@unbrained/pm-cli/sdk/authoring";
import { createExtensionTestHarness } from "@unbrained/pm-cli/sdk/testing";
import { readStandupWindowBoundary, readVerifiedStandupWindowEvents, scanStandupWindowEvents } from "../index.ts";
import type { StandupWindowEventScan } from "../index.ts";
import { readVerifiedStandupHistory, requireVerifiedStandupHistories } from "../verified-history.ts";
import { removeRuntimeFixture, runtimeCommand, runtimeFixture } from "./runtime-fixture.ts";
import type { RuntimeFixture } from "./runtime-fixture.ts";

const early = "2019-01-01T00:00:00.000Z";
const backdated = "2018-01-01T00:00:00.000Z";
const forward = "2130-01-01T00:00:00.000Z";
const refused = { code: "history_unavailable", exitCode: 2 };

test("window checks current history only for touched items with a complete journal", async t => {
  const fixture = await runtimeFixture();
  const cursorFile = join(fixture.directory, "cursor.json");
  const output = join(fixture.directory, "window.json");
  try {
    const example = await locateItem(fixture.pmRoot, fixture.items[0].id);
    assert.ok(example);
    const { document } = await readLocatedItem(example);
    const quiet = Array.from({ length: 300 }, (_, index) => {
      const id = `runtime-quiet-${index}`;
      const untouched = { ...document, metadata: { ...document.metadata, id, title: `Quiet item ${index}` } };
      writeFileSync(getItemPath(fixture.pmRoot, untouched.metadata.type, id), serializeItemDocument(untouched));
      const entry = createHistoryEntry({ nowIso: early, author: "window-fixture", op: "create", before: emptyImportedDocument(), after: untouched });
      writeFileSync(getHistoryPath(fixture.pmRoot, id), JSON.stringify(entry) + "\n");
      return untouched;
    });
    await runtimeCommand(fixture, "standup window", { cursorFile, output });
    for (const { id } of fixture.items) await fixture.client.comments(id, { add: "New window activity" });

    const boundary = readStandupWindowBoundary(cursorFile).boundary;
    assert.ok(boundary);
    await readVerifiedStandupWindowEvents(fixture.pmRoot, boundary, 10000);
    const reads = t.mock.method(fsPromises, "readFile");
    const paths = [...fixture.items.map(({ id }) => id), ...quiet.map(({ metadata }) => metadata.id)];
    const countHistoryReads = () => {
      const counts = new Map<string, number>();
      const historyDir = join(fixture.pmRoot, "history");
      for (const { arguments: [path] } of reads.mock.calls) {
        if (typeof path === "string" && dirname(path) === historyDir) {
          const id = basename(path, ".jsonl");
          counts.set(id, (counts.get(id) ?? 0) + 1);
        }
      }
      return counts;
    };
    await readVerifiedStandupWindowEvents(fixture.pmRoot, boundary, 10000);
    const journalReads = countHistoryReads();
    reads.mock.resetCalls();
    const packet = await runtimeCommand(fixture, "standup window", { cursorFile });
    const windowReads = countHistoryReads();
    const extra = (id: string) => (windowReads.get(id) ?? 0) - (journalReads.get(id) ?? 0);
    assert.deepEqual(paths.filter(id => extra(id) !== 0).sort(), fixture.items.map(({ id }) => id).sort());
    assert.ok(fixture.items.every(({ id }) => extra(id) === 1));

    const unrelated = quiet[0];
    writeFileSync(getItemPath(fixture.pmRoot, unrelated.metadata.type, unrelated.metadata.id), serializeItemDocument({
      ...unrelated, metadata: { ...unrelated.metadata, title: "Unrecorded edit outside the window" },
    }));
    assert.deepEqual(await runtimeCommand(fixture, "standup window", { cursorFile }), packet);

    const unrelatedHistory = getHistoryPath(fixture.pmRoot, unrelated.metadata.id);
    const originalHistory = readFileSync(unrelatedHistory);
    rmSync(unrelatedHistory);
    await assert.rejects(runtimeCommand(fixture, "standup window", { cursorFile, maxEvents: "1" }), refused);
    writeFileSync(unrelatedHistory, originalHistory);

    writeFileSync(example.itemPath, serializeItemDocument({
      ...document, metadata: { ...document.metadata, title: "Unrecorded edit inside the window" },
    }));
    await assert.rejects(runtimeCommand(fixture, "standup window", { cursorFile }), refused);
    rmSync(example.itemPath);
    await assert.rejects(readVerifiedStandupHistory(fixture.pmRoot, example.id), refused);
    await assert.rejects(requireVerifiedStandupHistories(fixture.pmRoot, [example.id]), refused, "a history without its item");
  } finally { await removeRuntimeFixture(fixture); }
});

test("a second standup replays no history again, and a changed one is replayed and refused", async t => {
  const fixture = await runtimeFixture();
  // Both reports show the day, so the clock stands still between them.
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  try {
    const first = await runtimeCommand(fixture, "standup", { dryRun: true });
    // What the standup has verified is kept, so a check of all items right after it has nothing to replay.
    const kept = await verifyItemHistories(fixture.pmRoot, { cacheWrites: false });
    assert.deepEqual([kept.ok, kept.checked, kept.replayed], [true, fixture.items.length, 0]);
    assert.deepEqual(await runtimeCommand(fixture, "standup", { dryRun: true }), first);

    const history = getHistoryPath(fixture.pmRoot, fixture.items[0].id);
    writeFileSync(history, readFileSync(history, "utf8").replace(/"author":"[^"]*"/, '"author":"someone else"'));
    await assert.rejects(runtimeCommand(fixture, "standup", { dryRun: true }), refused);
    // A tracker that the SDK cannot read at all ends in the same refusal.
    writeFileSync(join(fixture.pmRoot, "settings.json"), "{broken");
    await assert.rejects(requireVerifiedStandupHistories(fixture.pmRoot, [fixture.items[0].id]), refused);
  } finally { await removeRuntimeFixture(fixture); }
});

/** Generate native no-op chain entries so a scratch tracker can cross page boundaries cheaply. */
async function appendUpdates(fixture: RuntimeFixture, id: string, count: number, ts: string): Promise<void> {
  const located = await locateItem(fixture.pmRoot, id);
  assert.ok(located);
  const { document } = await readLocatedItem(located);
  const record = createHistoryEntry({
    nowIso: ts, author: "window-fixture", op: "update", before: document, after: document,
    message: "alpha",
  });
  writeFileSync(getHistoryPath(fixture.pmRoot, id), (JSON.stringify(record) + "\n").repeat(count), { flag: "a" });
}

/** Fill the first page with one stream and return a different stream beyond it. */
async function seedCappedWindow(fixture: RuntimeFixture): Promise<string> {
  const [filler, unread] = fixture.items;
  await appendUpdates(fixture, filler.id, 1100, early);
  return unread.id;
}

/** Read the real SDK's pages and inject a mutation after the selected page returns. */
function raceAfterPage(fixture: RuntimeFixture, mutate: () => void | Promise<void>, after = 1) {
  let pages = 0;
  return {
    verifyHistoryEntries,
    async listMutationEvents(options: Parameters<typeof listMutationEvents>[0]) {
      assert.equal(options?.pmRoot, fixture.pmRoot);
      const page = await listMutationEvents(options);
      if (++pages === after) await mutate();
      return page;
    },
  };
}

/** Rewrite the leading no-op in a stream without changing its position, size or replay state. */
async function replaceFirstUpdate(path: string, truncate: boolean): Promise<void> {
  const { entries } = await readHistorySnapshot(path, basename(path, ".jsonl"));
  const prior = readFileSync(path, "utf8");
  const rewritten = entries.map((entry) => entry.message === "alpha"
    ? sealHistoryRecord({ ...entry, message: "bravo" })
    : entry);
  const bytes = rewritten.map((entry) => JSON.stringify(entry) + "\n").join("");
  assert.notEqual(bytes, prior);
  assert.equal(Buffer.byteLength(bytes), Buffer.byteLength(prior));
  if (truncate) writeFileSync(path, JSON.stringify(entries[0]) + "\n");
  writeFileSync(path, bytes);
}

test("quiet one-, two-, many-page and capped windows verify after paging", async () => {
  const fixture = await runtimeFixture();
  const id = fixture.items[0].id;
  try {
    // The first cap is exceeded on the only page; the last one leaves pages unread.
    for (const [extra, expectedPages, cap, sdkChecks] of [[0, 1, 1, 0], [0, 1, 10000, 0], [1000, 2, 10000, 0], [3000, 5, 10000, 0], [0, 1, 1, 1]]) {
      await appendUpdates(fixture, id, extra, forward);
      const pageLimits: number[] = [];
      const verifiedReads: number[] = [];
      const verified: HistoryEntry[][] = [];
      const scan = await readVerifiedStandupWindowEvents(fixture.pmRoot, null, cap, {
        async listMutationEvents(options) {
          assert.ok(options);
          if (!options.verify) {
            assert.equal(verified.length, 0, "chain checks start after paging");
            assert.equal(options.full, true);
          } else verifiedReads.push(options.limit!);
          pageLimits.push(options.limit!);
          return listMutationEvents(options);
        },
        verifyHistoryEntries(entries) {
          assert.equal(pageLimits.length, expectedPages);
          verified.push(entries);
          return verifyHistoryEntries(entries);
        },
      });
      assert.deepEqual(pageLimits, [...Array.from({ length: expectedPages }, () => 1000), ...Array.from({ length: sdkChecks }, () => 1)]);
      assert.equal(verifiedReads.length, sdkChecks);
      assert.equal(verified.flat().length, scan.totalEvents);
      assert.equal(verified.length, scan.maxOffsets.size);
      assert.equal(scan.pages, expectedPages);
      assert.equal(scan.source, "authoritative_history");
      assert.equal(scan.capped, cap === 1);
    }
  } finally { await removeRuntimeFixture(fixture); }
});

/** Run the same inter-page mutation against main's verified pager and the new reader. */
async function compareRace(
  fixture: RuntimeFixture,
  id: string,
  mutate: () => void | Promise<void>,
  after: number,
): Promise<StandupWindowEventScan> {
  const path = getHistoryPath(fixture.pmRoot, id);
  const bytes = readFileSync(path);
  const baseline = raceAfterPage(fixture, mutate, after);
  const expected = await scanStandupWindowEvents(
    (since) => baseline.listMutationEvents({ pmRoot: fixture.pmRoot, since, limit: 1000, verify: true }),
    null, 10000,
  );
  writeFileSync(path, bytes);
  const actual = await readVerifiedStandupWindowEvents(fixture.pmRoot, null, 10000, raceAfterPage(fixture, mutate, after));
  assert.deepEqual(actual, expected);
  return actual;
}

const races: Array<[string, number, (fixture: RuntimeFixture, id: string, path: string) => void | Promise<void>]> = [
  ["same-length rewrite", 1, (_fixture, _id, path) => replaceFirstUpdate(path, false)],
  ["truncate and regrow to the same length", 1, (_fixture, _id, path) => replaceFirstUpdate(path, true)],
  ["native compaction", 2, async (fixture, id) => {
    const result = await fixture.client.historyCompact(id, { force: true });
    assert.equal(result.changed, true);
  }],
  ["remove a previously read stream", 1, (_fixture, _id, path) => rmSync(path)],
  ["append before a page already read, with no later offset to reveal a gap", 1,
    (fixture, id) => appendUpdates(fixture, id, 1, backdated)],
  ["append forward after the last page", 2, (fixture, id) => appendUpdates(fixture, id, 1, forward)],
];

for (const [name, after, mutate] of races) {
  test("window matches main when writers " + name, async () => {
    const fixture = await runtimeFixture();
    const [target, filler] = fixture.items;
    const path = getHistoryPath(fixture.pmRoot, target.id);
    try {
      await appendUpdates(fixture, target.id, 3, early);
      await appendUpdates(fixture, filler.id, 1100, "2020-01-01T00:00:00.000Z");
      const before = await readVerifiedStandupWindowEvents(fixture.pmRoot, null, 10000);
      assert.equal(before.pages, 2);
      const scan = await compareRace(fixture, target.id, () => mutate(fixture, target.id, path), after);
      if (name.startsWith("remove")) {
        assert.deepEqual(scan.gapStreams, [target.id]);
      } else {
        assert.deepEqual(scan, before, "the current window retains the events it read");
      }
      if (name.startsWith("append")) {
        assert.ok(scan.lastEvent);
        const next = await readVerifiedStandupWindowEvents(fixture.pmRoot, {
          cursor: scan.nextCursor,
          last_ts: scan.lastEvent.ts,
          last_stream_id: scan.lastEvent.stream_id,
          last_stream_offset: scan.lastEvent.stream_offset,
          covered_streams: scan.maxOffsets,
          admitted_events: scan.totalEvents,
          admitted_at: scan.lastEvent.ts,
        }, 10000);
        assert.equal(next.windowEvents.length, 1);
        assert.equal(next.windowEvents[0].item_id, target.id);
        assert.equal(next.lateEvents, Number(name.startsWith("append before")));
      }
    } finally { await removeRuntimeFixture(fixture); }
  });
}

test("a same-length replacement that mixes two valid chains across pages refuses", async () => {
  const fixture = await runtimeFixture();
  const [target, filler] = fixture.items;
  const path = getHistoryPath(fixture.pmRoot, target.id);
  try {
    const located = await locateItem(fixture.pmRoot, target.id);
    assert.ok(located);
    const { document } = await readLocatedItem(located);
    const genesis = readFileSync(path, "utf8");
    const branch = (title: string) => {
      const changed = { ...document, metadata: { ...document.metadata, title } };
      return genesis + [
        createHistoryEntry({ nowIso: early, author: "window-fixture", op: "update", before: document, after: changed }),
        createHistoryEntry({ nowIso: forward, author: "window-fixture", op: "update", before: changed, after: document }),
      ].map((entry) => JSON.stringify(entry) + "\n").join("");
    };
    const first = branch("Alpha"), second = branch("Bravo");
    assert.equal(Buffer.byteLength(first), Buffer.byteLength(second));
    const replace = () => writeFileSync(path, second);
    await appendUpdates(fixture, filler.id, 1100, "2020-01-01T00:00:00.000Z");
    writeFileSync(path, first);
    const baseline = raceAfterPage(fixture, replace);
    const scan = await scanStandupWindowEvents(
      (since) => baseline.listMutationEvents({ pmRoot: fixture.pmRoot, since, limit: 1000, verify: true }), null, 10000,
    );
    assert.deepEqual(scan.gapStreams, []);
    writeFileSync(path, first);
    await assert.rejects(readVerifiedStandupWindowEvents(fixture.pmRoot, null, 10000, raceAfterPage(fixture, replace)), refused);
  } finally { await removeRuntimeFixture(fixture); }
});

/** Break one hash of a stored record; a negative index counts from the end. */
async function corruptEntry(fixture: RuntimeFixture, id: string, index: number, field: "record_hash" | "after_hash"): Promise<void> {
  const path = getHistoryPath(fixture.pmRoot, id);
  const { entries } = await readHistorySnapshot(path, id);
  entries.at(index)![field] = "0".repeat(64);
  writeFileSync(path, entries.map((entry) => JSON.stringify(entry) + "\n").join(""));
}

/** Append a backdated and a forward record after the first page, so the scan sees an offset gap. */
async function gapAfterPage(fixture: RuntimeFixture, id: string, afterwards?: () => Promise<void>) {
  await appendUpdates(fixture, id, 1100, early);
  return raceAfterPage(fixture, async () => {
    await appendUpdates(fixture, id, 1, backdated);
    await appendUpdates(fixture, id, 1, forward);
    await afterwards?.();
  });
}

test("verified pages still report an already visible offset gap as incomplete", async () => {
  const fixture = await runtimeFixture();
  const id = fixture.items[0].id;
  try {
    const sdk = await gapAfterPage(fixture, id);
    const sizes: number[] = [];
    const scan = await readVerifiedStandupWindowEvents(fixture.pmRoot, null, 10000, {
      ...sdk,
      verifyHistoryEntries(entries) {
        sizes.push(entries.length);
        return verifyHistoryEntries(entries);
      },
    });
    assert.deepEqual(scan.gapStreams, [id]);
    assert.equal(Math.max(...sizes), 1101, "the later offset stays outside the verified prefix");
  } finally { await removeRuntimeFixture(fixture); }
});

test("a corrupt record behind an offset gap refuses instead of being counted", async () => {
  const fixture = await runtimeFixture();
  const id = fixture.items[0].id;
  try {
    const sdk = await gapAfterPage(fixture, id, () => corruptEntry(fixture, id, -1, "record_hash"));
    await assert.rejects(readVerifiedStandupWindowEvents(fixture.pmRoot, null, 10000, sdk), refused);
  } finally { await removeRuntimeFixture(fixture); }
});

test("a corrupt retained deleted stream outside the window refuses before writing packet or boundary", async () => {
  const fixture = await runtimeFixture();
  const options = { cursorFile: join(fixture.directory, "cursor.json"), output: join(fixture.directory, "window.json") };
  try {
    const deleted = await fixture.client.create({ title: "Work already reported", type: "Task" });
    const id = deleted.item.id;
    await fixture.client.delete(id);
    await runtimeCommand(fixture, "standup window", options);
    const previous = [readFileSync(options.cursorFile), readFileSync(options.output)];
    await corruptEntry(fixture, id, 0, "record_hash");
    await assert.rejects(runtimeCommand(fixture, "standup window", options), refused);
    assert.deepEqual([readFileSync(options.cursorFile), readFileSync(options.output)], previous);
  } finally { await removeRuntimeFixture(fixture); }
});

test("a capped run still refuses a chain corrupted on an unread page", async () => {
  const fixture = await runtimeFixture();
  try {
    const unread = await seedCappedWindow(fixture);
    const sdk = raceAfterPage(fixture, () => corruptEntry(fixture, unread, 0, "after_hash"));
    await assert.rejects(readVerifiedStandupWindowEvents(fixture.pmRoot, null, 1, sdk), refused);
  } finally { await removeRuntimeFixture(fixture); }
});

test("an empty SDK stream adds no events and a broken JSONL line refuses", async () => {
  const fixture = await runtimeFixture();
  try {
    const before = await readVerifiedStandupWindowEvents(fixture.pmRoot, null, 10000);
    const empty = getHistoryPath(fixture.pmRoot, "runtime-empty");
    writeFileSync(empty, " \n");
    const page = await listMutationEvents({ pmRoot: fixture.pmRoot, verify: true, limit: 1 });
    assert.equal(page.verified_streams, before.maxOffsets.size + 1);
    assert.deepEqual(await readVerifiedStandupWindowEvents(fixture.pmRoot, null, 10000), before);
    writeFileSync(empty, "{broken\n");
    await assert.rejects(readVerifiedStandupWindowEvents(fixture.pmRoot, null, 10000), refused);
    await assert.rejects(listMutationEvents({ pmRoot: fixture.pmRoot, verify: true, limit: 1 }));
  } finally { await removeRuntimeFixture(fixture); }
});

test("valid sealed timestamps with a UTC offset match main despite SDK normalization", async () => {
  const fixture = await runtimeFixture();
  try {
    await appendUpdates(fixture, fixture.items[0].id, 1, "2019-01-01T01:00:00+01:00");
    const expected = await scanStandupWindowEvents(
      (since) => listMutationEvents({ pmRoot: fixture.pmRoot, since, limit: 1000, verify: true }), null, 10000,
    );
    assert.deepEqual(await readVerifiedStandupWindowEvents(fixture.pmRoot, null, 10000), expected);
    const id = fixture.items[0].id;
    const sdk = raceAfterPage(fixture, () => replaceFirstUpdate(getHistoryPath(fixture.pmRoot, id), false));
    await assert.rejects(readVerifiedStandupWindowEvents(fixture.pmRoot, null, 10000, sdk), refused);
  } finally { await removeRuntimeFixture(fixture); }
});

test("missing records or repeated offsets refuse instead of certifying a different event", async () => {
  const fixture = await runtimeFixture();
  try {
    for (const defect of ["missing", "duplicate"]) {
      const sdk = {
        verifyHistoryEntries,
        async listMutationEvents(options: Parameters<typeof listMutationEvents>[0]) {
          const page = await listMutationEvents(options);
          if (defect === "missing") delete page.events[0].entry;
          else page.events.push(page.events[0]);
          return page;
        },
      };
      await assert.rejects(readVerifiedStandupWindowEvents(fixture.pmRoot, null, 10000, sdk), refused);
    }
  } finally { await removeRuntimeFixture(fixture); }
});

test("window packets and retained coverage match the verified-per-page release across three pages", async () => {
  const fixture = await runtimeFixture();
  try {
    const baseline = "f5181831c2cef7b77f933ff075b4ea39c3a359fc";
    const directory = join(fixture.directory, "baseline");
    mkdirSync(directory);
    const archive = execFileSync("git", ["archive", baseline, "dist", "package.json"], { maxBuffer: 8 * 1024 * 1024 });
    execFileSync("tar", ["-x", "-C", directory], { input: archive });
    symlinkSync(resolve("node_modules"), join(directory, "node_modules"), process.platform === "win32" ? "junction" : "dir");
    const { default: extension } = createRequire(import.meta.url)(join(directory, "dist", "index.js")) as { default: ExtensionModule };
    const previous = await createExtensionTestHarness(extension, { name: "pm-slack-standup", capabilities: ["commands", "schema", "importers", "preflight", "services"] });
    try {
      const old = { cursorFile: join(fixture.directory, "old-cursor.json"), output: join(fixture.directory, "old-window.json") };
      const next = { cursorFile: join(fixture.directory, "new-cursor.json"), output: join(fixture.directory, "new-window.json") };
      const compare = async () => {
        const receipt = await previous.runCommand({ command: "standup window", pmRoot: fixture.pmRoot, options: old });
        assert.equal(receipt.handled, true);
        const packet = await runtimeCommand(fixture, "standup window", next);
        assert.deepEqual(packet, receipt.result);
        assert.deepEqual(readFileSync(next.output), readFileSync(old.output));
        const retained = (file: string) => JSON.parse(readFileSync(file, "utf8")) as { boundary: { admitted_at: string } };
        const before = retained(old.cursorFile), after = retained(next.cursorFile);
        assert.deepEqual(after, { ...before, boundary: { ...before.boundary, admitted_at: after.boundary.admitted_at } });
        return packet.window as { events: number; late_events: number; deleted_items: string[]; unsectioned_items: string[] };
      };
      const id = fixture.items[0].id;
      await appendUpdates(fixture, id, 2100, early);
      assert.ok((await compare()).events > 2000, "the baseline must read at least three pages");
      await appendUpdates(fixture, id, 2, backdated);
      const deleted = await fixture.client.create({ title: "Deleted work", type: "Task" });
      await fixture.client.delete(deleted.item.id);
      const canceled = await fixture.client.create({ title: "Canceled work", type: "Task" });
      await fixture.client.update(canceled.item.id, { status: "canceled" });
      const packet = await compare();
      assert.equal(packet.late_events, 2);
      assert.deepEqual(packet.deleted_items, [deleted.item.id]);
      assert.deepEqual(packet.unsectioned_items, [canceled.item.id]);
    } finally { await previous.deactivate(); }
  } finally { await removeRuntimeFixture(fixture); }
});
