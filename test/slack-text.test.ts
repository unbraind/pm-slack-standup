import assert from "node:assert/strict";
import test from "node:test";
import { buildBlockKit, buildStandupData, buildTextMessage, itemText, resolveStandupOptions, type Format, type PmItem } from "../index.ts";

const items: PmItem[] = [
  { id: "a", title: "Parse List<T> & warn <!channel>", status: "in_progress", type: "Task", assignee: "ada", sprint: "R&D <1>" },
  { id: "b", title: "Sync <b>", status: "blocked", type: "Task", blocked_reason: "Waits for\n <@U0> & the key" },
  { id: "c", title: "Remind", status: "open", type: "Feature", dependencies: [{ id: "<x>", kind: "blocked_by" }, {}] },
];
const data = buildStandupData(items, resolveStandupOptions({}, "slack").opts);
/** Options as the command resolves them. */
const options = (format: Format, flags: Record<string, unknown> = {}) => ({ ...resolveStandupOptions(flags, format).opts, format, mentionMap: { ada: "<@U1>" } });
/** The text of every block that Slack reads as markup. */
const markup = (flags: Record<string, unknown> = {}, format: Format = "blockkit") => buildBlockKit(data, options(format, flags)).blocks
  .flatMap((block) => [block.text, ...(block.elements as unknown[] ?? [])] as { type?: string; text?: string }[])
  .filter((entry) => entry?.type === "mrkdwn").map((entry) => entry.text).join("\n");

test("text of the tracker cannot notify anybody or lose characters in Slack", () => {
  for (const text of [markup(), markup({}, "plain"), markup({}, "markdown"), buildBlockKit(data, options("blockkit")).fallback, buildTextMessage(data, options("slack"))]) {
    assert.match(text, /• \[Task\] Parse List&lt;T&gt; &amp; warn &lt;!channel&gt; \(<@U1>\)/, "only the mention from the map is a mention");
    assert.match(text, /Sync &lt;b&gt; \(Waits for &lt;@U0&gt; &amp; the key\)/);
    assert.match(text, /Remind \(blocked by &lt;x&gt;\)/);
    assert.deepEqual(text.match(/<[^>]*>/g), ["<@U1>"]);
  }
  assert.deepEqual(markup({ compact: true }, "plain").match(/<[^>]*>/g), null);
  assert.match(markup({ "group-by": "sprint" }), /\*R&amp;D &lt;1&gt;\*/);
});

test("other formats show the text as it is", () => {
  for (const format of ["plain", "markdown"] as const) {
    const text = buildTextMessage(data, options(format));
    assert.match(text, /Parse List<T> & warn <!channel>/);
    assert.match(text, /Sync <b> \(Waits for <@U0> & the key\)/);
  }
});

test("a reason shows only while the work is blocked", () => {
  assert.equal(itemText({ id: "d", title: "Go", status: "open", blocked_reason: "Old" }, {}), "Go");
  assert.equal(itemText({ id: "d", title: "Go", status: "blocked", blocked_reason: "  " }, {}), "Go");
  assert.equal(itemText({ id: "d", title: "Go", status: "blocked", blocked_by: "e", blocked_reason: "Needs the key" }, {}), "Go (blocked by e; Needs the key)");
});

test("a cut never leaves half of an escaped character", () => {
  for (let pad = 2960; pad < 3000; pad++) {
    const long = buildStandupData([{ id: "a", title: `${"x".repeat(pad)}<<<<<<<<<<<<<<<<<<<<`, status: "in_progress" }], options("blockkit"));
    const [text] = buildBlockKit(long, options("blockkit")).blocks.map((block) => (block.text as { text?: string } | undefined)?.text ?? "").filter((entry) => entry.includes("xxx"));
    assert.ok(text.length <= 3000);
    assert.match(text, /(?:x|&lt;)…$/);
  }
});
