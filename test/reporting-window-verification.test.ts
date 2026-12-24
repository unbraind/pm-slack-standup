import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { basename, join, resolve } from "node:path";
import test from "node:test";
import {
  createHistoryEntry, getHistoryPath, listMutationEvents, locateItem, readHistorySnapshot, readLocatedItem, sealHistoryRecord,
  verifyHistoryEntries,
} from "@unbrained/pm-cli/sdk";
import type { HistoryEntry } from "@unbrained/pm-cli/sdk";
import type { ExtensionModule } from "@unbrained/pm-cli/sdk/authoring";
import { createExtensionTestHarness } from "@unbrained/pm-cli/sdk/testing";
import { readVerifiedStandupWindowEvents } from "../index.ts";
import { removeRuntimeFixture, runtimeCommand, runtimeFixture } from "./runtime-fixture.ts";
import type { RuntimeFixture } from "./runtime-fixture.ts";

const early = "2019-01-01T00:00:00.000Z";
const backdated = "2018-01-01T00:00:00.000Z";
const forward = "2130-01-01T00:00:00.000Z";
const refused = { code: "history_unavailable", exitCode: 2 };

/** Generate native no-op chain entries so a scratch tracker can cross page boundaries cheaply. */
async function appendUpdates(fixture: RuntimeFixture, id: string, count: number, ts: string): Promise<void> {
  const located = await locateItem(fixture.pmRoot, id);
  assert.ok(located);
  const { document } = await readLocatedItem(located);
  const record = createHistoryEntry({
    nowIso: ts, author: "window-fixture", op: "update", before: document, after: document,
    context: { window_fixture: "alpha" },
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
    readHistorySnapshot,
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
  const rewritten = entries.map((entry) => entry.context?.window_fixture === "alpha"
    ? sealHistoryRecord({ ...entry, context: { ...entry.context, window_fixture: "bravo" } })
    : entry);
  const bytes = rewritten.map((entry) => JSON.stringify(entry) + "\n").join("");
  assert.notEqual(bytes, prior);
  assert.equal(Buffer.byteLength(bytes), Buffer.byteLength(prior));
  if (truncate) writeFileSync(path, JSON.stringify(entries[0]) + "\n");
  writeFileSync(path, bytes);
}

test("quiet one-, two-, many-page and capped windows verify each SDK snapshot once", async () => {
  const fixture = await runtimeFixture();
  const id = fixture.items[0].id;
  const expectedStreams = readdirSync(join(fixture.pmRoot, "history")).filter((file) => file.endsWith(".jsonl")).sort();
  try {
    mkdirSync(join(fixture.pmRoot, "history", "ignored.jsonl"));
    writeFileSync(join(fixture.pmRoot, "history", "ignored.txt"), "not a stream");
    for (const [extra, expectedPages, cap] of [[0, 1, 10000], [1000, 2, 10000], [3000, 5, 10000], [0, 1, 1]]) {
      await appendUpdates(fixture, id, extra, early);
      const pageModes: boolean[] = [];
      const verified: string[] = [];
      const readStreams = new Map<HistoryEntry[], string>();
      const scan = await readVerifiedStandupWindowEvents(fixture.pmRoot, null, cap, {
        async listMutationEvents(options) {
          assert.equal(readStreams.size, 0, "verification snapshots are read after the last page");
          pageModes.push(options?.verify === true);
          return listMutationEvents(options);
        },
        async readHistorySnapshot(path, subject) {
          const snapshot = await readHistorySnapshot(path, subject);
          readStreams.set(snapshot.entries, basename(path));
          return snapshot;
        },
        verifyHistoryEntries(entries) {
          const file = readStreams.get(entries);
          assert.ok(file, "the chain verifier must use the SDK snapshot");
          verified.push(file);
          return verifyHistoryEntries(entries);
        },
      });
      assert.deepEqual(pageModes, Array.from({ length: expectedPages }, () => false));
      assert.equal(readStreams.size, expectedStreams.length);
      assert.deepEqual(verified.sort(), expectedStreams);
      assert.equal(scan.pages, expectedPages);
      assert.equal(scan.source, "authoritative_history");
      assert.equal(scan.capped, cap === 1);
    }
  } finally { await removeRuntimeFixture(fixture); }
});

const earlyStreamRaces: Array<[string, (fixture: RuntimeFixture, id: string, path: string) => unknown | Promise<unknown>]> = [
  ["same-length rewrite", (_fixture, _id, path) => replaceFirstUpdate(path, false)],
  ["truncate and regrow to the same length", (_fixture, _id, path) => replaceFirstUpdate(path, true)],
  ["native compaction", async (fixture, id) => {
    const result = await fixture.client.historyCompact(id, { force: true });
    assert.equal(result.changed, true);
  }],
  ["remove a previously read stream", (_fixture, _id, path) => rmSync(path)],
  ["append before a page already read, with no later offset to reveal a gap",
    (fixture, id) => appendUpdates(fixture, id, 1, backdated)],
];

for (const [name, mutate] of earlyStreamRaces) {
  test("window refuses " + name, async () => {
    const fixture = await runtimeFixture();
    const [target, filler] = fixture.items;
    const path = getHistoryPath(fixture.pmRoot, target.id);
    try {
      await appendUpdates(fixture, target.id, 3, backdated);
      await appendUpdates(fixture, filler.id, 1100, early);
      const sdk = raceAfterPage(fixture, async () => { await mutate(fixture, target.id, path); });
      await assert.rejects(readVerifiedStandupWindowEvents(fixture.pmRoot, null, 10000, sdk), refused);
    } finally { await removeRuntimeFixture(fixture); }
  });
}

test("verified pages still report an already visible offset gap as incomplete", async () => {
  const fixture = await runtimeFixture();
  const id = fixture.items[0].id;
  try {
    await appendUpdates(fixture, id, 1100, early);
    const sdk = raceAfterPage(fixture, async () => {
      await appendUpdates(fixture, id, 1, backdated);
      await appendUpdates(fixture, id, 1, forward);
    });
    const scan = await readVerifiedStandupWindowEvents(fixture.pmRoot, null, 10000, sdk);
    assert.deepEqual(scan.gapStreams, [id]);
  } finally { await removeRuntimeFixture(fixture); }
});

test("verification observes forward events beyond the last page and verifies the extended scan", async () => {
  const fixture = await runtimeFixture();
  const id = fixture.items[0].id;
  try {
    await appendUpdates(fixture, id, 1100, early);
    const steady = await readVerifiedStandupWindowEvents(fixture.pmRoot, null, 10000);
    const sdk = raceAfterPage(fixture, () => appendUpdates(fixture, id, 1, forward), steady.pages);
    const scan = await readVerifiedStandupWindowEvents(fixture.pmRoot, null, 10000, sdk);
    assert.equal(scan.lastEvent?.ts, forward);
    assert.equal(scan.totalEvents, steady.totalEvents + 1);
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
    const path = getHistoryPath(fixture.pmRoot, id);
    const { entries } = await readHistorySnapshot(path, id);
    entries[0].after_hash = "0".repeat(64);
    writeFileSync(path, entries.map((entry) => JSON.stringify(entry) + "\n").join(""));
    await assert.rejects(runtimeCommand(fixture, "standup window", options), refused);
    assert.deepEqual([readFileSync(options.cursorFile), readFileSync(options.output)], previous);
  } finally { await removeRuntimeFixture(fixture); }
});

test("a capped run still refuses a chain corrupted on an unread page", async () => {
  const fixture = await runtimeFixture();
  try {
    const unread = await seedCappedWindow(fixture);
    const path = getHistoryPath(fixture.pmRoot, unread);
    const { entries } = await readHistorySnapshot(path, unread);
    const sdk = raceAfterPage(fixture, () => {
      entries[0].after_hash = "0".repeat(64);
      writeFileSync(path, entries.map((entry) => JSON.stringify(entry) + "\n").join(""));
    });
    await assert.rejects(readVerifiedStandupWindowEvents(fixture.pmRoot, null, 1, sdk), refused);
  } finally { await removeRuntimeFixture(fixture); }
});

test("verification handles empty or unavailable history directories", async () => {
  const fixture = await runtimeFixture();
  const directory = join(fixture.pmRoot, "history");
  try {
    rmSync(directory, { recursive: true });
    const scan = await readVerifiedStandupWindowEvents(fixture.pmRoot, null, 10000);
    assert.equal(scan.totalEvents, 0);
    const unavailable = raceAfterPage(fixture, () => writeFileSync(directory, "not a directory"));
    await assert.rejects(readVerifiedStandupWindowEvents(fixture.pmRoot, null, 10000, unavailable), refused);
  } finally { await removeRuntimeFixture(fixture); }
});

test("verification rejects invalid or sub-millisecond timestamps even beyond the cap", async () => {
  const fixture = await runtimeFixture();
  try {
    const unread = await seedCappedWindow(fixture);
    const path = getHistoryPath(fixture.pmRoot, unread);
    const native = readFileSync(path, "utf8");
    for (const timestamp of ["2130-01-01T00:00:00.1234Z", "2130-02-31T00:00:00.000Z"]) {
      const sdk = raceAfterPage(fixture, () => appendUpdates(fixture, unread, 1, timestamp));
      await assert.rejects(readVerifiedStandupWindowEvents(fixture.pmRoot, null, 1, sdk), refused);
      writeFileSync(path, native);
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
