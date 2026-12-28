import assert from "node:assert/strict";
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";
import { parseItemDocument, serializeItemDocument, type ItemMetadata } from "@unbrained/pm-cli/sdk";

/** Folders that hold tracked item documents rather than runtime tracker state. */
const ITEM_FOLDERS = ["chores", "decisions", "features", "issues", "tasks"] as const;

const TRACKER_ROOT = new URL("../.agents/pm/", import.meta.url);
const GITHUB_REFERENCE_TAG = /^gh:[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+#[1-9]\d*$/i;
const GITHUB_ISSUE_URL = /^https?:\/\/(?:www\.)?github\.com\/([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)\/(?:issues|pull)\/([1-9]\d*)\/?(?:[?#]\S*)?$/i;

/** One tracked item with its release attribution, references, and explicit import claims. */
interface TrackedItem {
  id: string;
  status: string;
  release: string;
  closeReason: string;
  provenanceTags: string[];
  importIdentities: Set<string>;
}

/** Read persisted GitHub ownership fields in the importer's case-insensitive repository and number domain. */
function githubImportIdentities(metadata: Record<string, unknown>): Set<string> {
  const identities = new Set<string>();
  for (const [field, value] of Object.entries(metadata)) {
    if (typeof value !== "string") continue;
    if (/^github_?url$/i.test(field) || field === "external_ref") {
      const link = GITHUB_ISSUE_URL.exec(value.trim());
      if (link && Number.isSafeInteger(Number(link[2]))) {
        identities.add(`${link[1]!.toLowerCase()}#${link[2]}`);
      }
    }
    if (field === "external_ref" && GITHUB_REFERENCE_TAG.test(value) && Number.isSafeInteger(Number(value.split("#")[1]))) {
      identities.add(value.slice(3).toLowerCase());
    }
  }
  const repo = typeof metadata.github_repo === "string" ? metadata.github_repo.trim().replace(/\/+$/, "").toLowerCase() : "";
  const number = metadata.github_number;
  if (/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo) && typeof number === "number" && Number.isSafeInteger(number) && number > 0) {
    identities.add(`${repo}#${number}`);
  }
  return identities;
}

/** Read each tracked document's native header, keeping body text out of identity checks. */
function readTrackedItems(root = TRACKER_ROOT): TrackedItem[] {
  return ITEM_FOLDERS.flatMap((folder) =>
    readdirSync(new URL(`${folder}/`, root))
      .filter((file) => /\.toon$/.test(file))
      .map((file) => {
        const { metadata } = parseItemDocument(readFileSync(new URL(`${folder}/${file}`, root), "utf8"), { format: "toon" });
        return {
          id: file.replace(/\.toon$/, ""),
          status: metadata.status,
          release: metadata.release ?? "",
          closeReason: metadata.close_reason ?? "",
          provenanceTags: (metadata.tags ?? []).filter((tag) => GITHUB_REFERENCE_TAG.test(tag)),
          importIdentities: githubImportIdentities(metadata),
        };
      }));
}

/** Require at most one owner of each explicit GitHub identity across the tracker. */
function assertUniqueImportOwners(items: readonly TrackedItem[]): void {
  const ownerByIdentity = new Map<string, string>();
  for (const item of items) {
    for (const identity of item.importIdentities) {
      const owner = ownerByIdentity.get(identity);
      assert.equal(owner, undefined, `GitHub import identity ${identity} has multiple owners: ${owner}, ${item.id}`);
      ownerByIdentity.set(identity, item.id);
    }
  }
}

/** Map each changelog release heading to the section text below it. */
function readChangelogSections(): Map<string, string> {
  const changelog = readFileSync(new URL("../CHANGELOG.md", import.meta.url), "utf8");
  const headings = [...changelog.matchAll(/^## (\S+) - \S+.*$/gm)];
  const sections = new Map<string, string>();
  for (let index = 0; index < headings.length; index += 1) {
    const heading = headings[index]!;
    const end = index + 1 < headings.length ? headings[index + 1]!.index! : changelog.length;
    sections.set(heading[1]!, changelog.slice(heading.index! + heading[0].length, end));
  }
  return sections;
}

test("calendar annotation work keeps separate release provenance from the October pin policy", () => {
  const historical = readFileSync(new URL("../.agents/pm/issues/pm-slack-standup-6wvl.toon", import.meta.url), "utf8");
  const calendar = readFileSync(new URL("../.agents/pm/issues/pm-slack-standup-calendar-pins-195.toon", import.meta.url), "utf8");
  assert.match(historical, /^title: Check external action pin properties without freezing Dependabot revisions$/m);
  assert.match(historical, /^release: 2026\.10\.21$/m);
  assert.match(historical, /^status: closed$/m);
  assert.doesNotMatch(historical, /^acceptance_criteria: Calendar release/m);
  assert.ok(
    readChangelogSections().get("2026.10.21")?.includes("[pm-slack-standup-6wvl]("),
    "the delivered October action-pin entry must stay generated under 2026.10.21",
  );
  assert.match(calendar, /^title: Accept calendar annotations only on trusted reusable workflow job pins$/m);
  assert.doesNotMatch(calendar, /^release: 2026\.10\.21$/m);
  const items = new Map(readTrackedItems().map((item) => [item.id, item]));
  assert.deepEqual(items.get("pm-slack-standup-calendar-pins-195")?.provenanceTags, [
    "gh:unbraind/pm-slack-standup#191",
    "gh:unbraind/pm-slack-standup#192",
    "gh:unbraind/pm-slack-standup#195",
    "gh:unbraind/pm-slack-standup#212",
  ]);
  assert.deepEqual(items.get("pm-slack-standup-6wvl")?.provenanceTags, []);
});

test("the tracker retains GitHub attribution and has unique explicit import owners", () => {
  const items = readTrackedItems();
  assert.ok(items.some((item) => item.provenanceTags.length > 0), "the tracker must keep GitHub provenance tags");
  assertUniqueImportOwners(items);
});

test("the sync pair and shared reference tags preserve the curated row and history on repeat validation", (t) => {
  const directory = mkdtempSync(join(tmpdir(), "standup-import-provenance-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  for (const folder of [...ITEM_FOLDERS, "history"]) mkdirSync(join(directory, folder));
  const root = pathToFileURL(directory + "/");
  const curated = "pm-slack-standup-vpn3";
  const curatedPath = `chores/${curated}.toon`;
  const historyPath = `history/${curated}.jsonl`;
  for (const path of [curatedPath, historyPath]) copyFileSync(new URL(path, TRACKER_ROOT), join(directory, path));
  const before = [curatedPath, historyPath].map((path) => readFileSync(join(directory, path)));
  const local = parseItemDocument(before[0]!.toString(), { format: "toon" });
  const imported = "pm-slack-standup-github-efbbd7c92737-152";
  const githubUrl = "https://github.com/unbraind/pm-slack-standup/issues/152";
  const imports: ItemMetadata = {
    ...local.metadata, id: imported, type: "Issue", author: "pm-github",
    title: "Point the npm homepage at the package's website and link the author",
    github_number: 152, github_url: githubUrl, github_link_only: false,
  };
  writeFileSync(join(directory, `issues/${imported}.toon`), serializeItemDocument({ metadata: imports, body: "" }, { format: "toon" }));
  const other = "pm-slack-standup-reference-fixture";
  writeFileSync(join(directory, `tasks/${other}.toon`), serializeItemDocument({
    metadata: { ...local.metadata, id: other, type: "Task" },
    body: `Example GitHub metadata:\n\ngithub_url: ${githubUrl}\n`,
  }, { format: "toon" }));

  for (let run = 0; run < 2; run += 1) {
    const items = readTrackedItems(root);
    const claims = new Map(items.map((item) => [item.id, [...item.importIdentities]]));
    assert.deepEqual(claims, new Map([
      [curated, []],
      [imported, ["unbraind/pm-slack-standup#152"]],
      [other, []],
    ]));
    assert.ok(items.every((item) => item.provenanceTags.includes("gh:unbraind/pm-slack-standup#152")));
    assertUniqueImportOwners(items);
    assert.deepEqual([curatedPath, historyPath].map((path) => readFileSync(join(directory, path))), before);
  }
});

test("two explicit owners collide even when their reference tags differ", () => {
  const first: TrackedItem = {
    id: "imported", status: "open", release: "", closeReason: "", provenanceTags: ["gh:example/widgets#152"],
    importIdentities: githubImportIdentities({ github_url: "https://github.com/Example/Widgets/issues/152", github_number: 152 }),
  };
  for (const metadata of [
    { github_url: "https://github.com/example/widgets/pull/152?view=all", github_link_only: true },
    { github_repo: " EXAMPLE/Widgets/ ", github_number: 152 },
    { external_ref: "gh:EXAMPLE/widgets#152" },
  ]) {
    const second = { ...first, id: "linked", provenanceTags: [], importIdentities: githubImportIdentities(metadata) };
    assert.throws(() => assertUniqueImportOwners([first, second]), /example\/widgets#152 has multiple owners: imported, linked/);
  }
  const otherRepo = { ...first, id: "other-repo", importIdentities: githubImportIdentities({ github_repo: "example/other", github_number: 152 }) };
  assertUniqueImportOwners([first, otherRepo]);
});

test("every closed delivered item keeps its changelog entry under its declared release", () => {
  const sections = readChangelogSections();
  for (const item of readTrackedItems()) {
    if (item.status !== "closed" || !item.release || item.closeReason.startsWith("duplicate of")) continue;
    // Release values naming no section (future, next, or pre-tag history) ship no generated section.
    const section = sections.get(item.release);
    if (section === undefined) continue;
    // An item that was closed long after its release is listed where the close was recorded, with its release.
    const late = [...sections.values()].some((text) => text.split("\n").some((line) => line.includes(`[${item.id}](`) && line.endsWith(`(recorded late, declared release ${item.release})`)));
    assert.ok(late || section.includes(`[${item.id}](`), `${item.id} must stay listed under ${item.release}`);
  }
});
