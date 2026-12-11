import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import { isPair, isScalar, isSeq, parseDocument, type Scalar, visit } from "yaml";

/** Owners whose external actions and reusable workflows may run here. */
const TRUSTED_OWNERS = new Set(["actions", "oven-sh", "github", "dependabot", "unbraind"]);

/** Offline tag observations validate annotations, never restrict future commits. */
const OBSERVED_VERSIONS = new Map<string, string>([
  ["actions/checkout@v7.0.1", "3d3c42e5aac5ba805825da76410c181273ba90b1"],
  ["actions/setup-node@v7.0.0", "820762786026740c76f36085b0efc47a31fe5020"],
  ["actions/setup-node@v7.1.0", "949feb2413d6458794dcd2491c4babbbce0c15c1"],
  ["oven-sh/setup-bun@v2.2.0", "0c5077e51419868618aeaa5fe8019c62421857d6"],
]);

/** Upstream pm-github release tags and package versions observed at their commits. */
const PM_GITHUB_RELEASES = new Map<number, string>([
  [2026_11_02, "a935d7b9cefde7c5099e552914653217e1024c3f"],
  [2026_11_25, "3e453a856a0327acf6cc241ad6a15179b5ee9c54"],
]);

/** Canonical pm-ops tags independently resolved to their reusable workflow commits. */
const PM_OPS_RELEASES = new Map([
  ["v2026.11.27", "e5c9fd92c1877e70a66f8c61eee467f825cce475"],
  ["v2026.12.07", "9d0be8d622209aa8416cddfa8cf2dac319da5f01"],
]);

/** Read the annotation from the physical line containing this uses scalar. */
function pinComment(workflow: string, value: Scalar): string {
  const tail = workflow.slice(value.range![1], value.range![2]);
  const match = /^[ \t]+# (\S[^\r\n]*?)[ \t]*(?:\r?\n)?$/.exec(tail);
  assert.ok(match, "version comment must be on the uses line with exactly one space after #");
  return match[1]!;
}

/** Compare both calendar spellings as YYYYMMDD against offline repository-level observations. */
function pmGithubRelease(comment: string, revision: string): number | undefined {
  const parts = /^(?:v|pm-github )([1-9]\d{3})\.(0?[1-9]|1[0-2])\.(0?[1-9]|[12]\d|3[01])$/.exec(comment);
  const release = parts ? Number(parts[1]) * 10_000 + Number(parts[2]) * 100 + Number(parts[3]) : undefined;
  assertObservedRelease(PM_GITHUB_RELEASES, release, revision, `${comment}: comment disagrees with observed pm-github release at ${revision}`);
  return release;
}

/** Check both directions of an observed package release and commit mapping. */
function assertObservedRelease<Release>(observations: ReadonlyMap<Release, string>, release: Release | undefined, revision: string, mismatch: string): void {
  for (const [observedRelease, observedRevision] of observations) {
    if (release === observedRelease) assert.equal(revision, observedRevision, mismatch);
    if (revision === observedRevision) assert.equal(release, observedRelease, mismatch);
  }
}

/** Check action and reusable-workflow uses paths; local actions are allowed and Docker actions refused. */
function assertActionPins(workflow: string): void {
  const document = parseDocument(workflow);
  assert.deepEqual(document.errors, [], "workflow must be valid YAML");
  visit(document, {
    Alias() { assert.fail("workflow aliases require a separate pin-policy review"); },
    Pair(_key, pair, path) {
      if (!isScalar(pair.key) || pair.key.value !== "uses") return;
      const keys = path.filter(isPair).map(parent => isScalar(parent.key) ? parent.key.value : undefined);
      // Direct job mappings have two ancestor pairs; step mappings also pass through a sequence.
      const jobReference = path.length === 6 && keys.length === 2;
      const stepReference = path.length === 9 && keys.length === 3 && keys[2] === "steps" && isSeq(path.at(-2));
      if (keys[0] !== "jobs" || typeof keys[1] !== "string" || (!jobReference && !stepReference)) return;
      const value = pair.value;
      assert.ok(isScalar(value) && typeof value.value === "string", "uses must contain one literal reference");
      assert.ok(["PLAIN", "QUOTE_DOUBLE", "QUOTE_SINGLE"].includes(value.type!), "uses must be a single-line scalar");
      assert.doesNotMatch(workflow.slice(value.range![0], value.range![1]), /[\r\n]/, "uses must be a single-line scalar");
      const reference = value.value;
      if (reference.startsWith("./")) return;
      assert.ok(!reference.startsWith("docker://"), "Docker actions are not permitted by the action-pin policy");
      const pin = /^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)*)@([0-9a-f]{40})$/.exec(reference);
      assert.ok(pin, `${reference}: external actions require a full 40-hex commit SHA`);
      assert.ok(TRUSTED_OWNERS.has(pin[1]!), `${reference}: untrusted owner`);
      const version = pinComment(workflow, value);
      const semver = /^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
      if (jobReference && pin[1] === "unbraind" && pin[2] === "pm-ops/.github/workflows/daily-release.yml") {
        assert.match(version, /^v[1-9]\d{3}\.(0[1-9]|1[0-2])\.(0[1-9]|[12]\d|3[01])(?:-\d+)?$/, `${reference}: missing or malformed version comment`);
        assertObservedRelease(PM_OPS_RELEASES, version, pin[3]!, `${version}: comment disagrees with observed pm-ops release at ${pin[3]}`);
        return;
      }
      const packageWorkflow = jobReference && pin[1] === "unbraind" && pin[2]!.startsWith("pm-github/.github/workflows/");
      const release = packageWorkflow ? pmGithubRelease(version, pin[3]!) : undefined;
      assert.ok(release !== undefined || semver.test(version), `${reference}: missing or malformed version comment`);
      const observed = OBSERVED_VERSIONS.get(`${pin[1]}/${pin[2]}@${version}`);
      if (observed !== undefined) assert.equal(pin[3], observed, `${reference}: comment disagrees with observed tag`);
    },
  });
}

/** Validate a nonempty workflow inventory without requiring actions in each workflow. */
function assertWorkflowInventory(workflows: readonly string[]): void {
  assert.ok(workflows.length > 0, "workflow inventory must not be empty");
  for (const workflow of workflows) assertActionPins(workflow);
}

test("every external workflow action has an immutable pin and version annotation from a trusted owner", () => {
  const directory = new URL("../.github/workflows/", import.meta.url);
  const workflows = readdirSync(directory).filter((file) => /\.ya?ml$/.test(file));
  assertWorkflowInventory(workflows.map((file) => readFileSync(new URL(file, directory), "utf8")));
});

test("workflow inventory accepts spaced uses keys with valid pins", () => {
  assertWorkflowInventory([`jobs:
  check:
    steps:
      - uses : actions/setup-node@${"a".repeat(40)} # v99.2.3
`]);
});

test("trusted package workflows accept calendar tags in job references only", () => {
  const sha = "a".repeat(40);
  const novemberRevision = "a935d7b9cefde7c5099e552914653217e1024c3f";
  for (const tag of ["v2026.11.02", "v2026.01.09", "v2026.1.09"]) {
    const revision = tag === "v2026.11.02" ? novemberRevision : sha;
    assertReferenceFragment(`uses: unbraind/pm-github/.github/workflows/check.yml@${revision} # ${tag}`);
    assert.throws(() => assertReferenceFragment(`- uses: unbraind/pm-github/.github/workflows/check.yml@${sha} # ${tag}`), /missing or malformed version comment/);
  }
  // Unpadded annotations also match strict semver, which remains valid for steps.
  for (const prefix of ["uses:", "- uses:"]) {
    assertReferenceFragment(`${prefix} unbraind/pm-github/.github/workflows/check.yml@${novemberRevision} # v2026.11.2`);
  }
  // The 2026.11.15 caller contract: package-annotated calendar releases on job references.
  for (const annotation of ["pm-github 2026.11.15", "pm-github 2026.1.9"]) {
    assertReferenceFragment(`uses: unbraind/pm-github/.github/workflows/pm-github-sync.yml@${sha} # ${annotation}`);
    assert.throws(() => assertReferenceFragment(`- uses: unbraind/pm-github/.github/workflows/pm-github-sync.yml@${sha} # ${annotation}`), /missing or malformed version comment/);
  }
});

test("the Daily Release job accepts the observed padded pm-ops tag and future calendar tags", () => {
  const workflow = "unbraind/pm-ops/.github/workflows/daily-release.yml";
  const observed = "9d0be8d622209aa8416cddfa8cf2dac319da5f01";
  const future = "a".repeat(40);
  assertReferenceFragment(`uses: ${workflow}@${observed} # v2026.12.07`);
  assertReferenceFragment(`uses: ${workflow}@${future} # v2027.01.05-1`);
  assert.throws(() => assertReferenceFragment(`uses: ${workflow}@${observed} # v2026.12.08`), /disagrees with observed pm-ops release/);
  assert.throws(() => assertReferenceFragment(`uses: ${workflow}@${future} # v2026.12.07`), /disagrees with observed pm-ops release/);
  for (const fragment of [
    `- uses: ${workflow}@${observed} # v2026.12.07`,
    `uses: unbraind/pm-ops/.github/workflows/other.yml@${observed} # v2026.12.07`,
    `uses: ${workflow}@main # v2026.12.07`,
    ...["v2027.1.05", "v2027.13.05", "v2027.01.32", "v2027.01.05-extra"].map(tag => `uses: ${workflow}@${future} # ${tag}`),
  ]) assert.throws(() => assertReferenceFragment(fragment), /missing or malformed version comment|require a full 40-hex commit SHA/);
});

test("both Dependabot job pins match the observed November 2 release in either annotation format", () => {
  const revision = "a935d7b9cefde7c5099e552914653217e1024c3f";
  for (const name of ["closeout", "sync"]) {
    const uses = `uses: unbraind/pm-github/.github/workflows/pm-github-${name}.yml@${revision}`;
    for (const comment of ["v2026.11.02", "v2026.11.2", "pm-github 2026.11.02", "pm-github 2026.11.2"]) {
      assertReferenceFragment(`${uses} # ${comment}`);
    }
  }
});

test("a known pm-github release requires its observed SHA for either reusable workflow", () => {
  for (const name of ["closeout", "sync"]) {
    const uses = `uses: unbraind/pm-github/.github/workflows/pm-github-${name}.yml@${"b".repeat(40)}`;
    for (const comment of ["v2026.11.02", "pm-github 2026.11.2"]) {
      assert.throws(() => assertReferenceFragment(`${uses} # ${comment}`), /disagrees with observed pm-github release/);
    }
  }
});

test("a known pm-github SHA rejects other calendar releases and ordinary SemVer annotations", () => {
  const uses = "uses: unbraind/pm-github/.github/workflows/pm-github-sync.yml@a935d7b9cefde7c5099e552914653217e1024c3f";
  for (const comment of ["v2026.11.03", "pm-github 2026.11.3", "v1.2.3"]) {
    assert.throws(() => assertReferenceFragment(`${uses} # ${comment}`), /disagrees with observed pm-github release/);
  }
});

test("calendar annotations retain owner, package, pin and comment boundaries", () => {
  const sha = "a".repeat(40);
  for (const reference of [
    `actions/setup-node@${sha} # v2026.11.02`,
    `actions/pm-github/.github/workflows/check.yml@${sha} # v2026.11.02`,
    `unbraind/other/.github/workflows/check.yml@${sha} # v2026.11.02`,
    "unbraind/pm-github/.github/workflows/check.yml@main # v2026.11.02",
    `unbraind/pm-github/.github/workflows/check.yml@${sha} # v2026.00.02`,
    `unbraind/pm-github/.github/workflows/check.yml@${sha} # v2026.13.02`,
    `unbraind/pm-github/.github/workflows/check.yml@${sha} # v2026.11.00`,
    `unbraind/pm-github/.github/workflows/check.yml@${sha} # v2026.11.032`,
    `unbraind/pm-github/.github/workflows/check.yml@${sha} #  v2026.11.02`,
    `unbraind/pm-github/.github/workflows/check.yml@${sha} # v2026.11.02 trailing`,
    `unbraind/pm-github/.github/workflows/check.yml@${sha} # pm-github v2026.11.02`,
    `unbraind/pm-github/.github/workflows/check.yml@${sha} # pm-github 2026.11.02 trailing`,
    `unbraind/pm-github/.github/workflows/check.yml@${sha} # pm-changelog 2026.11.02`,
    `unbraind/pm-github/.github/workflows/check.yml@${sha} # pm-github 2026.13.02`,
    `unbraind/pm-github/.github/workflows/check.yml@${sha} # pm-github 2026.11.00`,
    `unbraind/pm-github/.github/workflows/check.yml@${sha} # pm-github 2026.11.032`,
  ]) assert.throws(() => assertReferenceFragment(`uses: ${reference}`), reference);
});

test("workflow inventory rejects quoted uses keys with mutable tag pins", () => {
  assert.throws(() => assertWorkflowInventory([`jobs:
  check:
    "uses": unbraind/example/.github/workflows/check.yml@v1.2.3 # v1.2.3
`]), /external actions require a full 40-hex commit SHA/);
});

test("workflow inventory accepts action-free workflows", () => {
  assertWorkflowInventory([`jobs:
  check:
    runs-on: ubuntu-latest
    steps:
      - run: echo ready
`]);
});

test("workflow inventory ignores uses text nested inside a with input", () => {
  assertWorkflowInventory([`jobs:
  check:
    steps:
      - uses : ./actions/local
        with:
          text: |
            uses: actions/setup-node@v7.1.0
            "uses": actions/setup-node@main
`]);
});

/** Embed hostile reference fragments in actual job or step locations before validation. */
function assertReferenceFragment(source: string): void {
  const prefix = source.startsWith("-") ? "jobs:\n  check:\n    steps:\n" : "jobs:\n  check:\n";
  const indent = source.startsWith("-") ? "      " : "    ";
  assertActionPins(prefix + source.split("\n").map(line => indent + line).join("\n"));
}

test("the pin gate accepts future commits without refreshing a commit allow-list", () => {
  assertReferenceFragment(`- uses: actions/setup-node@${"a".repeat(40)} # v99.2.3`);
  assertReferenceFragment(`uses: actions/setup-node@${"a".repeat(40)} # v99.2.3`);
  assertReferenceFragment("- uses: actions/setup-node@820762786026740c76f36085b0efc47a31fe5020 # v99.2.3");
  assertReferenceFragment('- uses: "actions/setup-node@949feb2413d6458794dcd2491c4babbbce0c15c1" # v7.1.0');
  assertReferenceFragment("uses: 'actions/setup-node@949feb2413d6458794dcd2491c4babbbce0c15c1' # v7.1.0");
  assertReferenceFragment("- uses: ./actions/local");
});

test("the pin gate rejects malformed version-comment spacing and missing v prefixes", () => {
  for (const comment of ["#v7.1.0", "#  v7.1.0", "#    v7.1.0", "#\tv7.1.0", "# \tv7.1.0", "# 7.1.0"]) {
    assert.throws(() => assertReferenceFragment(`- uses: actions/setup-node@949feb2413d6458794dcd2491c4babbbce0c15c1 ${comment}`), comment);
  }
});

test("the pin gate rejects mutable, undocumented and untrusted external references", () => {
  const sha = "a".repeat(40);
  for (const reference of [
    "actions/setup-node@v7.1.0 # v7.1.0",
    "actions/setup-node@main # v7.1.0",
    "actions/setup-node@abcdef0 # v7.1.0",
    `actions/setup-node@${sha}`,
    `unknown/setup-node@${sha} # v7.1.0`,
    `actions/setup-node@${sha} # v7`,
    `actions/setup-node@${sha} # v07.1.0`,
    "actions/setup-node@949feb2413d6458794dcd2491c4babbbce0c15c1 # v7.0.0",
    "docker://alpine:3.20",
    `docker://alpine@sha256:${"a".repeat(64)}`,
    "actions/setup-node", '"unterminated', "",
    `actions/setup-node@${"g".repeat(40)} # v7.1.0`,
    `${"actions/setup-node@" + sha} # v7.1.0 trailing`,
    `|\n    actions/setup-node@${sha} # v7.1.0`,
  ]) assert.throws(() => assertReferenceFragment(`- uses: ${reference}`), reference);
  for (const body of [
    '- { uses: "actions/setup-node@main" }',
    '"uses": actions/setup-node@main # v7.1.0',
    '- uses: [actions/setup-node@main]',
    '- uses: null',
    `- uses: actions/setup-node@${sha}\n  # v7.1.0`,
    `- uses: &pin actions/setup-node@${sha} # v7.1.0\n- uses: *pin`,
    'uses: ./local\nuses: actions/setup-node@main',
  ]) assert.throws(() => assertReferenceFragment(body), body);
});

test("read-only CI checkouts never persist repository credentials", () => {
  const workflow = readFileSync(new URL("../.github/workflows/ci.yml", import.meta.url), "utf8");
  const checkoutSteps = workflow.split(/\n(?=\s*- name: Checkout\s*$)/m).slice(1);
  assert.equal(checkoutSteps.length, 2, "CI must keep both Linux and Windows checkout steps under this gate");
  for (const step of checkoutSteps) {
    const checkoutBlock = step.split(/\n(?=\s*- name: )/m, 1)[0]!;
    assert.match(
      checkoutBlock,
      /^\s*persist-credentials:\s*false\s*$/m,
      "every read-only CI checkout must disable persisted credentials",
    );
  }
});


test("pin policy ignores ordinary inputs named uses at job and step scope", () => {
  assertActionPins(`jobs:
  reusable:
    uses: unbraind/example/.github/workflows/check.yml@${"a".repeat(40)} # v99.2.3
    with:
      uses: ordinary job input
  check:
    env:
      uses: ordinary environment value
    steps:
      - uses: ./actions/local
        with:
          uses: ordinary step input
      - run: echo ready
        env:
          uses: ordinary step environment
`);
});

test("pin policy rejects escaped multiline source references before local or SHA acceptance", () => {
  for (const reference of [`actions/setup-node@${"a".repeat(40)}`, "./actions/local"]) {
    for (const newline of ["\n", "\r\n"]) {
      const split = reference.length - 4;
      const scalar = '"' + reference.slice(0, split) + "\\" + newline + "          " + reference.slice(split) + '" # v99.2.3';
      assert.throws(() => assertActionPins(`jobs:
  check:
    steps:
      - uses: ${scalar}
`), /uses must be a single-line scalar/);
    }
  }
});


test("quick and deep tiers retain exact runtime floors and runner contracts", () => {
  const ci = parseDocument(readFileSync(new URL("../.github/workflows/ci.yml", import.meta.url), "utf8")).toJS();
  const deep = parseDocument(readFileSync(new URL("../.github/workflows/ci-deep.yml", import.meta.url), "utf8")).toJS();
  assert.deepEqual(ci.jobs.test.strategy.matrix["node-version"], ["22.18.0", 26]);
  assert.equal(ci.jobs.test["runs-on"], "ubuntu-latest");
  assert.equal(ci.jobs["windows-acceptance-launcher"]["runs-on"], "windows-latest");
  for (const job of Object.values(ci.jobs) as Record<string, unknown>[]) assert.ok(Number(job["timeout-minutes"]) <= 30);
  assert.equal(ci.on.push, undefined);
  assert.deepEqual(deep.jobs.deep.strategy.matrix, { "node-version": ["22.18.0", 26], "package-manager": ["npm", "bun"] });
  assert.match(deep.jobs.deep["runs-on"], /PM_LOCAL_DEEP.*self-hosted.*pm-local.*ubuntu-latest/);
  assert.equal(deep.jobs.deep["timeout-minutes"], 120);
  const checkout = deep.jobs.deep.steps.find((step: { name: string }) => step.name === "Checkout");
  assert.equal(checkout.with["persist-credentials"], false);
});


/** Check the installed-host release floor and return a normalized pin for caller-pair comparison. */
function pmGithubCallerPin(name: string, source: string): string {
  const workflow = parseDocument(source);
  const jobId = `gated-${name}`;
  const job = workflow.toJS().jobs[jobId];
  const uses = workflow.getIn(["jobs", jobId, "uses"], true);
  assert.ok(isScalar(uses) && typeof uses.value === "string", `${name} must use a literal workflow reference`);
  const revision = new RegExp(`^unbraind/pm-github/\\.github/workflows/pm-github-${name}\\.yml@([0-9a-f]{40})$`).exec(uses.value)?.[1];
  assert.ok(revision, `${name} must pin a full commit`);
  const release = pmGithubRelease(pinComment(source, uses), revision);
  // This is the first release whose gated import works with the installed pm CLI.
  assert.ok(release !== undefined && release >= 2026_11_25, `${name} must not pin a release older than 2026.11.25`);
  assert.equal(job.with?.["pm-github-version"], undefined);
  assert.equal(job["runs-on"], undefined);
  return `${revision} ${release}`;
}

test("sync and closeout compare both prefixes and calendar padding at the same release floor", () => {
  const workflow = (name: string, sha: string, comment: string): string =>
    `jobs:\n  gated-${name}:\n    uses: unbraind/pm-github/.github/workflows/pm-github-${name}.yml@${sha} # ${comment}\n`;
  const current = "3e453a856a0327acf6cc241ad6a15179b5ee9c54";
  for (const name of ["sync", "closeout"]) {
    assert.equal(pmGithubCallerPin(name, workflow(name, current, "v2026.11.25")),
      pmGithubCallerPin(name, workflow(name, current, "pm-github 2026.11.25")));
    assert.throws(() => pmGithubCallerPin(name, workflow(name, current, "v2026.11.26")), /disagrees with observed/);
    assert.throws(() => pmGithubCallerPin(name, workflow(name, "a935d7b9cefde7c5099e552914653217e1024c3f", "v2026.11.02")),
      /older than 2026.11.25/);
  }
  const future = "b".repeat(40);
  assert.equal(pmGithubCallerPin("sync", workflow("sync", future, "v2027.01.02")),
    pmGithubCallerPin("closeout", workflow("closeout", future, "pm-github 2027.1.2")));
});

test("pm-github callers share one pinned release without a version override, and Dependabot moves them together", () => {
  const pins = ["sync", "closeout"].map(name => pmGithubCallerPin(name,
    readFileSync(new URL(`../.github/workflows/pm-github-${name}.yml`, import.meta.url), "utf8")));
  assert.equal(pins[0], pins[1], "sync and closeout must use one reviewed release");
  const updates = parseDocument(readFileSync(new URL("../.github/dependabot.yml", import.meta.url), "utf8")).toJS().updates as { "package-ecosystem": string; groups?: Record<string, { patterns?: string[] }> }[];
  const actions = updates.filter(update => update["package-ecosystem"] === "github-actions");
  assert.equal(actions.length, 1, "one github-actions update entry");
  assert.deepEqual(actions[0].groups?.["pm-github-workflows"]?.patterns, ["unbraind/pm-github/*"]);
  const release = parseDocument(readFileSync(new URL("../.github/workflows/release.yml", import.meta.url), "utf8")).toJS().jobs.release;
  assert.match(release.uses, /^unbraind\/pm-ops\/\.github\/workflows\/daily-release\.yml@[a-f0-9]{40}$/);
  assert.equal(release["runs-on"], undefined);
  assert.equal(release.permissions["id-token"], "write");
});
