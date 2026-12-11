The workflow action-pin gate checks properties rather than freezing approved
revisions. Every external action or reusable workflow must use a full 40-digit
lowercase hexadecimal commit SHA, an owner in the explicit allow-list, and an
exact `# vX.Y.Z` annotation. For a job calling a reusable workflow in
`unbraind/pm-github`, either `# v2026.11.02` or `# pm-github 2026.11.2`
names the same package release. The year has four digits. Months 1–12 and
days 1–31 can each have a single leading zero when below 10. The canonical
`unbraind/pm-ops/.github/workflows/daily-release.yml` job uses the padded
`# vYYYY.MM.DD` tag, with an optional numeric release suffix such as `-1`.
Steps and other references keep the ordinary three-part SemVer syntax. All annotations must
start with exactly one space after `#` on the physical line of the pinned SHA.
A YAML syntax-tree walk prevents quoted keys, flow mappings and block scalars
from evading the gate. Aliases are refused pending an explicit policy review.
The gate inventories every workflow, including
CodeQL, Dependabot and reusable workflow callers.
Inventory uses parsed YAML rather than raw key spelling: `uses :` and quoted
`"uses":` keys receive the same pin checks. Workflows without actions are valid,
and `uses:` text within a scalar input is data rather than an action reference.

The inventory compares known action tags with offline observations. An ordinary
action may acquire a new tag on an existing commit. For package workflow jobs,
the inventory also checks the package release declared at each recorded commit.
For example, upstream tag `v2026.11.02` points to
`a935d7b9cefde7c5099e552914653217e1024c3f`, where the package version is
`2026.11.2`. Either annotation spelling must match that SHA, and a different
release on that SHA fails. A new release on a new SHA can pass offline without
updating the observations. Its upstream relationship is then unverified.

The installed CLI requires the sync and closeout callers to use the same commit
and calendar release, at or above `2026.11.25`. They compare the numeric release
across both comment formats. A truthful historical pin can pass the inventory
and still fall below the callers’ compatibility floor.

The tracker gate preserves the historical October pin-policy and calendar
annotation attribution. Multiple items may reference the same GitHub issue
or pull request with a `gh:owner/repo#number` tag. The gated sync may place a
separate imported item alongside those references. CI requires each explicit
GitHub import identity to have at most one owner across the tracker.

Local `./` actions are permitted. Docker `docker://` references are rejected,
including digest references: container image approval is outside this policy.
Adding container actions requires a separately reviewed digest and image policy.

Dependabot preserves the version-comment format it finds. Existing major-only
comments are expanded to exact versions so future bumps update both the SHA and
version. PR #126's original patch was applied locally; its legacy `# v7`
annotations were expanded to the verified `# v7.1.0` tag, and all four workflow
security tests passed. The original patch has comment-format conflicts with the
required full-version migration; these are resolved to the new full version,
without changing any other patch content. This formatting migration is part of the gate repair;
the dependency bump remains owned by Dependabot.

Pin validation applies only to `jobs.<job_id>.uses` and
`jobs.<job_id>.steps[*].uses`. Inputs or environment fields named `uses` are
ordinary values. Every reference, including a local action, must occupy one
physical source line; escaped line breaks in quoted YAML scalars are refused.
