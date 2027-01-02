# Changelog

## Unreleased

### Added

- Require pm 2027.1.2 and verify each history once, so a standup of a large tracker takes a quarter of the time ([pm-slack-standup-verify-many](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/features/pm-slack-standup-verify-many.toon))

## 2027.1.2 - 2027-01-02

### Fixed

- Limit standup window history work to relevant items ([pm-slack-standup-emka](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/issues/pm-slack-standup-emka.toon))

### Security

- Use a patched glob in the coverage tool ([pm-slack-standup-glob-15](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/chores/pm-slack-standup-glob-15.toon))

## 2027.1.1 - 2027-01-01

### Dependencies

- Bump unbraind/pm-ops/.github/workflows/daily-release.yml ([#334](https://github.com/unbraind/pm-slack-standup/pull/334))
- Bump the pm-github-workflows group with 2 updates ([#333](https://github.com/unbraind/pm-slack-standup/pull/333))
- Bump jscpd ([#335](https://github.com/unbraind/pm-slack-standup/pull/335))

## 2026.12.31 - 2026-12-31

### Dependencies

- Bump the pm-toolchain group with 3 updates ([#329](https://github.com/unbraind/pm-slack-standup/pull/329))

## 2026.12.30 - 2026-12-30

### Dependencies

- Bump minimatch from 11.0.12 to 11.0.31 ([#327](https://github.com/unbraind/pm-slack-standup/pull/327))
- Bump the pm-toolchain group with 3 updates ([#326](https://github.com/unbraind/pm-slack-standup/pull/326))

## 2026.12.29 - 2026-12-29

### Fixed

- The packed acceptance test runs out of time on the slower local runner ([pm-slack-standup-deep-acceptance-limit](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/issues/pm-slack-standup-deep-acceptance-limit.toon))

### Other

- Adopt pm-cli 2026.11.24 host-aligned SDK behaviour ([pm-slack-standup-sdk-1122](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/chores/pm-slack-standup-sdk-1122.toon)) (recorded late, declared release v2026.11.25)
- Adopt the released reusable Daily Release caller ([pm-slack-standup-release-caller-rollout](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/tasks/pm-slack-standup-release-caller-rollout.toon)) (recorded late, declared release v2026.11.15)
- Use the unbrained commit identity ([pm-slack-standup-identity-unbrained](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/chores/pm-slack-standup-identity-unbrained.toon)) (recorded late, declared release v2026.11.20)

### Closed

- Closed: resolvePmBin's fallback test asserts what is on the host above the fixture, not what the function does ([pm-slack-standup-zzsp](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/issues/pm-slack-standup-zzsp.toon)) (recorded late, declared release v2026.10.04)

### Dependencies

- Bump the pm-toolchain group with 3 updates ([#324](https://github.com/unbraind/pm-slack-standup/pull/324))
- Bump the pm-toolchain group with 3 updates ([#320](https://github.com/unbraind/pm-slack-standup/pull/320))

## 2026.12.28 - 2026-12-28

### Other

- Describe the declarations that the docstring check did not see ([pm-slack-standup-docstrings-after-interfaces](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/chores/pm-slack-standup-docstrings-after-interfaces.toon))

## 2026.12.27 - 2026-12-27

### Security

- A title with Slack markup can notify a whole channel ([pm-slack-standup-slack-text](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/issues/pm-slack-standup-slack-text.toon))

## 2026.12.26 - 2026-12-26

### Fixed

- A dropped Slack response ends the standup command without a result ([pm-slack-standup-xd3q](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/issues/pm-slack-standup-xd3q.toon))

## 2026.12.25 - 2026-12-25

### Dependencies

- Bump pm-changelog ([#311](https://github.com/unbraind/pm-slack-standup/pull/311))
- Bump the pm-github-workflows group with 2 updates ([#310](https://github.com/unbraind/pm-slack-standup/pull/310))

## 2026.12.24 - 2026-12-24

### Added

- Verify the mutation journal once per standup window ([pm-slack-standup-x0py](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/features/pm-slack-standup-x0py.toon))

### Fixed

- Authenticate CI release lookups and continue merged releases from their tag ([pm-slack-standup-ci-token-continuation](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/issues/pm-slack-standup-ci-token-continuation.toon))

### Dependencies

- Bump the pm-toolchain group with 2 updates ([#308](https://github.com/unbraind/pm-slack-standup/pull/308))
- Bump the dependencies group across 1 directory with 3 updates ([#300](https://github.com/unbraind/pm-slack-standup/pull/300))

## 2026.12.23 - 2026-12-23

### Dependencies

- Bump the pm-toolchain group with 2 updates ([#304](https://github.com/unbraind/pm-slack-standup/pull/304))

## 2026.12.22 - 2026-12-22

### Dependencies

- Bump the pm-toolchain group with 2 updates ([#302](https://github.com/unbraind/pm-slack-standup/pull/302))

## 2026.12.21 - 2026-12-21

### Dependencies

- Bump the pm-toolchain group with 2 updates ([#299](https://github.com/unbraind/pm-slack-standup/pull/299))

## 2026.12.18 - 2026-12-18

### Dependencies

- Bump unbraind/pm-ops/.github/workflows/daily-release.yml ([#297](https://github.com/unbraind/pm-slack-standup/pull/297))
- Bump the pm-github-workflows group with 2 updates ([#296](https://github.com/unbraind/pm-slack-standup/pull/296))
- Bump the codeql-action group with 2 updates ([#295](https://github.com/unbraind/pm-slack-standup/pull/295))

## 2026.12.17 - 2026-12-17

### Dependencies

- Bump pm-ops from 2026.12.11 to 2026.12.12 in the pm-toolchain group ([#293](https://github.com/unbraind/pm-slack-standup/pull/293))

## 2026.12.16 - 2026-12-16

### Fixed

- Use incremental c8 coverage merging in the remaining package gates ([pm-slack-standup-github-db3225403a4b-492](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/issues/pm-slack-standup-github-db3225403a4b-492.toon))

### Other

- Restore published release dates from their original tags ([pm-slack-standup-uw3z](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/chores/pm-slack-standup-uw3z.toon))

## 2026.12.15 - 2026-12-15

### Closed

- Closed: Daily gated issue sync is failing ([pm-slack-standup-github-efbbd7c92737-258](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/issues/pm-slack-standup-github-efbbd7c92737-258.toon))

### Dependencies

- Bump the dependencies group with 2 updates ([#286](https://github.com/unbraind/pm-slack-standup/pull/286))
- Bump the pm-toolchain group with 2 updates ([#285](https://github.com/unbraind/pm-slack-standup/pull/285))
- Bump the pm-toolchain group across 1 directory with 3 updates ([#282](https://github.com/unbraind/pm-slack-standup/pull/282))
- Bump @types/node ([#283](https://github.com/unbraind/pm-slack-standup/pull/283))

## 2026.12.13 - 2026-12-13

### Security

- Clear the moderate glob advisories in the development dependency graph ([pm-slack-standup-txks](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/tasks/pm-slack-standup-txks.toon))

## 2026.12.12 - 2026-12-12

### Fixed

- Accept canonical calendar tags for the Daily Release workflow pin ([pm-slack-standup-daily-release-calver](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/issues/pm-slack-standup-daily-release-calver.toon))

### Dependencies

- Bump unbraind/pm-ops/.github/workflows/daily-release.yml ([#271](https://github.com/unbraind/pm-slack-standup/pull/271))

## 2026.12.11 - 2026-12-11

### Other

- Use pm-ops' shared changelog date verifier export ([pm-slack-standup-shared-changelog-date](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/chores/pm-slack-standup-shared-changelog-date.toon))

### Dependencies

- Bump actions/setup-node from 7.1.0 to 7.2.0 ([#270](https://github.com/unbraind/pm-slack-standup/pull/270))
- Bump the pm-github-workflows group with 2 updates ([#269](https://github.com/unbraind/pm-slack-standup/pull/269))
- Bump @unbrained/pm-cli ([#272](https://github.com/unbraind/pm-slack-standup/pull/272))

## 2026.12.10 - 2026-12-10

### Dependencies

- Bump the pm-toolchain group across 1 directory with 2 updates ([#264](https://github.com/unbraind/pm-slack-standup/pull/264))

## 2026.12.7 - 2026-12-07

### Dependencies

- Bump the dependencies group with 2 updates ([#261](https://github.com/unbraind/pm-slack-standup/pull/261))

## 2026.12.5 - 2026-12-05

### Dependencies

- Bump pm-changelog ([#257](https://github.com/unbraind/pm-slack-standup/pull/257))
- Bump unbraind/pm-ops/.github/workflows/daily-release.yml ([#256](https://github.com/unbraind/pm-slack-standup/pull/256))
- Bump the codeql-action group with 2 updates ([#254](https://github.com/unbraind/pm-slack-standup/pull/254))
- Bump the pm-github-workflows group with 2 updates ([#255](https://github.com/unbraind/pm-slack-standup/pull/255))

## 2026.12.4 - 2026-12-04

### Dependencies

- Bump @unbrained/pm-cli from 2026.11.28 to 2026.11.30 in the pm-toolchain group ([#252](https://github.com/unbraind/pm-slack-standup/pull/252))

## 2026.11.30 - 2026-11-30

### Fixed

- Gated issue sync \#202 is blocked by the one-holder rule for GitHub reference tags ([pm-slack-standup-github-efbbd7c92737-230](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/issues/pm-slack-standup-github-efbbd7c92737-230.toon))
- Strict version-comment check blocks truthful padded CalVer workflow updates ([pm-slack-standup-github-efbbd7c92737-193](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/issues/pm-slack-standup-github-efbbd7c92737-193.toon))

### Dependencies

- Bump the pm-toolchain group across 1 directory with 3 updates ([#249](https://github.com/unbraind/pm-slack-standup/pull/249))
- Bump cross-spawn from 7.0.6 to 7.1.2 ([#247](https://github.com/unbraind/pm-slack-standup/pull/247))
- Bump the dependencies group across 1 directory with 2 updates ([#246](https://github.com/unbraind/pm-slack-standup/pull/246))
- Bump the pm-toolchain group with 3 updates ([#241](https://github.com/unbraind/pm-slack-standup/pull/241))

## 2026.11.27 - 2026-11-27

### Other

- Keep published dependency bullets when releases also have tracker items ([pm-slack-standup-changelog-dependency-updates](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/chores/pm-slack-standup-changelog-dependency-updates.toon))

## 2026.11.25 - 2026-11-25

### Dependencies

- Bump the codeql-action group with 2 updates ([#235](https://github.com/unbraind/pm-slack-standup/pull/235))
- Bump unbraind/pm-ops/.github/workflows/daily-release.yml from 2026.11.15 to 2026.11.22 ([#236](https://github.com/unbraind/pm-slack-standup/pull/236))

## 2026.11.20 - 2026-11-20

### Dependencies

- Bump unbraind/pm-ops/.github/workflows/daily-release.yml ([#227](https://github.com/unbraind/pm-slack-standup/pull/227))

## 2026.11.18 - 2026-11-18

### Dependencies

- Bump pm-changelog ([#221](https://github.com/unbraind/pm-slack-standup/pull/221))

## 2026.11.17 - 2026-11-17

### Fixed

- Synthetic HTTPS test webhook must advertise the address it listens on ([pm-slack-standup-wcyv](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/issues/pm-slack-standup-wcyv.toon))

### Closed

- Closed: CI Deep: synthetic localhost HTTPS fixture refuses connections on Node 22 and 26 ([pm-slack-standup-github-efbbd7c92737-214](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/issues/pm-slack-standup-github-efbbd7c92737-214.toon))

### Dependencies

- Bump eslint ([#219](https://github.com/unbraind/pm-slack-standup/pull/219))
- Bump @unbrained/pm-cli ([#218](https://github.com/unbraind/pm-slack-standup/pull/218))
- Bump @babel/eslint-parser ([#215](https://github.com/unbraind/pm-slack-standup/pull/215))

## 2026.11.15 - 2026-11-15

### Other

- Adopt pm-cli option contract and current toolchain ([pm-slack-standup-toolchain-1114b](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/chores/pm-slack-standup-toolchain-1114b.toon))

## 2026.11.13 - 2026-11-13

### Dependencies

- Bump the codeql-action group with 2 updates ([#205](https://github.com/unbraind/pm-slack-standup/pull/205))

## 2026.11.11 - 2026-11-11

### Fixed

- Accept calendar annotations only on trusted reusable workflow job pins ([pm-slack-standup-calendar-pins-195](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/issues/pm-slack-standup-calendar-pins-195.toon))

### Dependencies

- Bump jscpd ([#201](https://github.com/unbraind/pm-slack-standup/pull/201))
- Bump unbraind/pm-github/.github/workflows/pm-github-closeout.yml ([#191](https://github.com/unbraind/pm-slack-standup/pull/191))
- Bump unbraind/pm-github/.github/workflows/pm-github-sync.yml ([#192](https://github.com/unbraind/pm-slack-standup/pull/192))

## 2026.11.10 - 2026-11-10

### Dependencies

- Bump the pm-toolchain group with 3 updates ([#198](https://github.com/unbraind/pm-slack-standup/pull/198))

## 2026.11.9 - 2026-11-09

### Other

- Replace residual standup registration mock with SDK harness ([pm-slack-standup-sdk-harness-g9](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/chores/pm-slack-standup-sdk-harness-g9.toon))
- Adopt the 2026.11.4 toolchain and literal SDK field contract ([pm-slack-standup-toolchain-1104](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/chores/pm-slack-standup-toolchain-1104.toon))

### Dependencies

- Bump the pm-toolchain group with 3 updates ([#196](https://github.com/unbraind/pm-slack-standup/pull/196))
- Bump the codeql-action group with 2 updates ([#190](https://github.com/unbraind/pm-slack-standup/pull/190))

## 2026.11.4 - 2026-11-04

### Fixed

- Investigate packed npm and Bun acceptance exceeding the unchanged local timeout under shared load ([pm-slack-standup-packed-timing](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/issues/pm-slack-standup-packed-timing.toon))

## 2026.11.3 - 2026-11-03

### Dependencies

- Bump eslint ([#183](https://github.com/unbraind/pm-slack-standup/pull/183))
- Bump the codeql-action group across 1 directory with 2 updates ([#170](https://github.com/unbraind/pm-slack-standup/pull/170))
- Bump unbraind/pm-github/.github/workflows/pm-github-closeout.yml ([#172](https://github.com/unbraind/pm-slack-standup/pull/172))
- Bump unbraind/pm-github/.github/workflows/pm-github-sync.yml ([#171](https://github.com/unbraind/pm-slack-standup/pull/171))

## 2026.11.2 - 2026-11-02

### Dependencies

- Bump @types/node ([#180](https://github.com/unbraind/pm-slack-standup/pull/180))
- Bump the pm-toolchain group with 3 updates ([#179](https://github.com/unbraind/pm-slack-standup/pull/179))

## 2026.11.1 - 2026-11-01

### Added

- Cursor-complete standup reporting windows: build from a certified event boundary and retain the exact next boundary ([pm-slack-standup-kovw](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/features/pm-slack-standup-kovw.toon))

## 2026.10.30 - 2026-10-30

### Fixed

- Restore generated notes for prepared 2026.10.29 ([pm-slack-standup-release-notes-1029](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/issues/pm-slack-standup-release-notes-1029.toon))

### Dependencies

- Bump the pm-toolchain group with 3 updates ([#169](https://github.com/unbraind/pm-slack-standup/pull/169))

## 2026.10.29 - 2026-10-29

### Added

- Compare selected standup commitments with revision-cited outcomes and scope changes ([pm-slack-standup-commitment-variance](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/features/pm-slack-standup-commitment-variance.toon))
- Report progress gains with evidence revisions across standup windows ([pm-slack-standup-progress-evidence](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/features/pm-slack-standup-progress-evidence.toon))

### Dependencies

- Bump the pm-toolchain group with 3 updates ([#165](https://github.com/unbraind/pm-slack-standup/pull/165))

## 2026.10.28 - 2026-10-28

### Added

- Make the 2026.10.23 pm toolchain bump pass: the regenerated changelog must adopt pm-changelog's new Closed section ([pm-slack-standup-jnje](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/chores/pm-slack-standup-jnje.toon))

### Other

- Stop Hound from linting generated dist/ output ([pm-slack-standup-hound-generated-dist](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/chores/pm-slack-standup-hound-generated-dist.toon))

### Dependencies

- Bump the pm-toolchain group with 3 updates ([#162](https://github.com/unbraind/pm-slack-standup/pull/162))

## 2026.10.27 - 2026-10-27

### Changed

- Use the pm SDK for certified standup reads and lifecycle roles ([pm-slack-standup-jti0](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/chores/pm-slack-standup-jti0.toon))

### Dependencies

- Bump @unbrained/pm-cli ([#158](https://github.com/unbraind/pm-slack-standup/pull/158))
- Bump the pm-toolchain group across 1 directory with 3 updates ([#154](https://github.com/unbraind/pm-slack-standup/pull/154))

## 2026.10.26 - 2026-10-26

### Other

- Point the npm homepage at the package catalog and link the author ([pm-slack-standup-vpn3](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/chores/pm-slack-standup-vpn3.toon))

### Closed

- Closed: Point the npm homepage at the package's website and link the author ([pm-slack-standup-github-efbbd7c92737-152](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/issues/pm-slack-standup-github-efbbd7c92737-152.toon))

### Dependencies

- Bump jscpd ([#155](https://github.com/unbraind/pm-slack-standup/pull/155))

## 2026.10.25 - 2026-10-25

### Added

- Show declared decision requests in periodic standups ([pm-slack-standup-murn](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/features/pm-slack-standup-murn.toon))
- Add --format blocks, --schedule, --include-blockers, --team, --compact to pm-slack-standup ([pm-slack-standup-9o06](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/features/pm-slack-standup-9o06.toon))

### Other

- Revalidate delivered decision-request sections on the current public tracker ([pm-slack-standup-defb](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/tasks/pm-slack-standup-defb.toon))
- Correct tracker reconciliation review records ([pm-slack-standup-rh0e](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/chores/pm-slack-standup-rh0e.toon))

### Dependencies

- Bump the pm-toolchain group across 1 directory with 3 updates ([#140](https://github.com/unbraind/pm-slack-standup/pull/140))

## 2026.10.23 - 2026-10-23

### Dependencies

- Bump unbraind/pm-github/.github/workflows/pm-github-closeout.yml ([#144](https://github.com/unbraind/pm-slack-standup/pull/144))
- Bump unbraind/pm-github/.github/workflows/pm-github-sync.yml ([#145](https://github.com/unbraind/pm-slack-standup/pull/145))
- Bump the codeql-action group with 2 updates ([#143](https://github.com/unbraind/pm-slack-standup/pull/143))

## 2026.10.21 - 2026-10-21

### Changed

- Adopt pm-github 2026.10.16: default-branch-safe gated sync and daily gated closeout PRs ([pm-slack-standup-0bdz](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/chores/pm-slack-standup-0bdz.toon))
- Enable the gated GitHub issue sync and drop the braces chain ([pm-slack-standup-maint1014](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/chores/pm-slack-standup-maint1014.toon))

### Fixed

- Propagate the docstring gate entry guard fix ([pm-slack-standup-9d6m](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/issues/pm-slack-standup-9d6m.toon))
- Check external action pin properties without freezing Dependabot revisions ([pm-slack-standup-6wvl](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/issues/pm-slack-standup-6wvl.toon))

### Security

- Restore a clean full audit after the unpatched braces advisory is resolved ([pm-slack-standup-2sjh](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/issues/pm-slack-standup-2sjh.toon))

### Other

- Enable GitHub CodeQL code scanning ([pm-slack-standup-52od](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/chores/pm-slack-standup-52od.toon))
- Certify pm-slack-standup on PM CLI/SDK 2026.10.4 and consolidate pending dependency updates ([pm-slack-standup-74w8](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/chores/pm-slack-standup-74w8.toon))

## 2026.10.20 - 2026-10-20

### Dependencies

- Bump the pm-toolchain group across 1 directory with 3 updates ([#135](https://github.com/unbraind/pm-slack-standup/pull/135))
- Bump eslint ([#136](https://github.com/unbraind/pm-slack-standup/pull/136))

## 2026.10.19 - 2026-10-19

### Dependencies

- Bump the pm-toolchain group with 3 updates ([#133](https://github.com/unbraind/pm-slack-standup/pull/133))

## 2026.10.18 - 2026-10-18

### Dependencies

- Bump actions/setup-node from 7.0.0 to 7.1.0 ([#126](https://github.com/unbraind/pm-slack-standup/pull/126))

## 2026.10.17 - 2026-10-17

### Dependencies

- Bump the codeql-action group across 1 directory with 2 updates ([#125](https://github.com/unbraind/pm-slack-standup/pull/125))

## 2026.10.16 - 2026-10-16

### Dependencies

- Bump the pm-toolchain group with 2 updates ([#124](https://github.com/unbraind/pm-slack-standup/pull/124))

## 2026.10.15 - 2026-10-15

### Dependencies

- Bump @unbrained/pm-cli ([#122](https://github.com/unbraind/pm-slack-standup/pull/122))
- Bump @unbrained/pm-cli ([#121](https://github.com/unbraind/pm-slack-standup/pull/121))

## 2026.10.14 - 2026-10-14

### Fixed

- Preserve Unicode code points when clipping Block Kit standup sections ([pm-slack-standup-github-efbbd7c92737-113](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/issues/pm-slack-standup-github-efbbd7c92737-113.toon))

## 2026.10.13 - 2026-10-13

### Dependencies

- Bump the dependencies group across 1 directory with 3 updates ([#116](https://github.com/unbraind/pm-slack-standup/pull/116))
- Bump the pm-toolchain group with 3 updates ([#115](https://github.com/unbraind/pm-slack-standup/pull/115))

## 2026.10.9 - 2026-10-09

### Dependencies

- Bump pm-ops ([#111](https://github.com/unbraind/pm-slack-standup/pull/111))

## 2026.10.8 - 2026-10-08

### Dependencies

- Bump @unbrained/pm-cli ([#109](https://github.com/unbraind/pm-slack-standup/pull/109))

## 2026.10.5 - 2026-10-05

### Fixed

- Require exact all-source 100/100/100/100 coverage and strict quality gates ([pm-slack-standup-7t31](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/issues/pm-slack-standup-7t31.toon))

### Security

- Removing the cmd.exe launch would close the shell-command alert, but the obvious version of that change breaks Windows ([pm-slack-standup-z1up](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/issues/pm-slack-standup-z1up.toon))

### Other

- Auto-merge green Dependabot updates and group the pm toolchain into one daily PR ([pm-slack-standup-gquv](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/tasks/pm-slack-standup-gquv.toon))

## 2026.10.4 - 2026-10-04

No changes.

## 2026.9.26 - 2026-09-26

### Fixed

- A publish that npm accepts late is reported as failed and the GitHub Release is skipped on bun mirror lag ([pm-slack-standup-ykpv](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/issues/pm-slack-standup-ykpv.toon))

### Other

- Certify pm CLI 2026.9.23 and adopt the guarded pm-ops merge-driver launcher ([pm-slack-standup-19up](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/chores/pm-slack-standup-19up.toon))

## 2026.9.25 - 2026-09-25

### Dependencies

- Bump @types/node from 26.5.1 to 26.6.2 ([#92](https://github.com/unbraind/pm-slack-standup/pull/92))
- Bump the codeql-action group with 2 updates ([#93](https://github.com/unbraind/pm-slack-standup/pull/93))

## 2026.9.23 - 2026-09-23

No changes.

## 2026.9.19 - 2026-09-19

### Dependencies

- Bump the codeql-action group across 1 directory with 2 updates ([#86](https://github.com/unbraind/pm-slack-standup/pull/86))
- Bump @types/node from 26.5.0 to 26.5.1 ([#85](https://github.com/unbraind/pm-slack-standup/pull/85))

## 2026.9.18 - 2026-09-18

### Other

- Certify pm CLI 2026.9.17 ([pm-slack-standup-5qt2](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/chores/pm-slack-standup-5qt2.toon))

## 2026.9.13 - 2026-09-13

### Other

- Certify pm CLI 2026.9.12 and the pm-ops 2026.9.11 auditor ([pm-slack-standup-d99b](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/chores/pm-slack-standup-d99b.toon))

### Dependencies

- Bump @types/node from 26.4.0 to 26.5.0 ([#80](https://github.com/unbraind/pm-slack-standup/pull/80))

## 2026.9.11 - 2026-09-11

### Other

- Certify pm CLI 2026.9.10 and pick up the canonical auditor fixes the lockfile was holding back ([pm-slack-standup-z4kx](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/chores/pm-slack-standup-z4kx.toon))

## 2026.9.9 - 2026-09-09

No changes.

## 2026.9.8 - 2026-09-08

### Security

- Consume the canonical attestation gate instead of carrying a copy of it ([pm-slack-standup-0jq7](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/chores/pm-slack-standup-0jq7.toon))

## 2026.9.6 - 2026-09-06

### Fixed

- Refuse quote-breaking arguments in the Windows cmd.exe launch ([pm-slack-standup-15ap](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/issues/pm-slack-standup-15ap.toon))
- Refuse a line break in a cmd.exe launch argument, which quoting cannot contain ([pm-slack-standup-lvgk](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/issues/pm-slack-standup-lvgk.toon))

### Closed

- Closed: Disable cmd.exe delayed expansion on the Windows pm launch path ([pm-slack-standup-bqr8](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/issues/pm-slack-standup-bqr8.toon))

### Dependencies

- Bump pm-changelog from 2026.8.17 to 2026.9.1 ([#70](https://github.com/unbraind/pm-slack-standup/pull/70))

## 2026.9.5 - 2026-09-05

### Security

- The Windows command-line quoting is quadratic on a backslash run, and a workspace path is exactly the string that carries one ([pm-slack-standup-j82b](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/issues/pm-slack-standup-j82b.toon))

## 2026.9.1 - 2026-09-01

### Fixed

- Group codeql-action bumps into one pull request to end the split-PR deadlock ([pm-slack-standup-dg6j](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/issues/pm-slack-standup-dg6j.toon))

### Other

- Converge the pinned pm-cli on 2026.8.31 and repair history hashes ([pm-slack-standup-kme9](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/chores/pm-slack-standup-kme9.toon))

### Dependencies

- Bump @types/node from 26.3.0 to 26.4.0 ([#64](https://github.com/unbraind/pm-slack-standup/pull/64))
- Bump the codeql-action group with 2 updates ([#65](https://github.com/unbraind/pm-slack-standup/pull/65))

## 2026.8.31 - 2026-08-31

### Fixed

- Keep publish-attestation bindings within their shell scope ([pm-slack-standup-8smy](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/issues/pm-slack-standup-8smy.toon))
- The publish-attestation gate misses a publish routed through an unquoted shell variable ([pm-slack-standup-83u3](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/issues/pm-slack-standup-83u3.toon))
- A failed provenance publish silently falls back to an unattested one ([pm-slack-standup-ofro](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/issues/pm-slack-standup-ofro.toon))

### Closed

- Closed: Fix PR 56 scalar execution-order bypass ([pm-slack-standup-nafb](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/issues/pm-slack-standup-nafb.toon))

## 2026.8.29 - 2026-08-29

### Dependencies

- Bump @unbrained/pm-cli from 2026.8.21 to 2026.8.25 ([#58](https://github.com/unbraind/pm-slack-standup/pull/58))
- Bump @types/node from 26.2.0 to 26.3.0 ([#57](https://github.com/unbraind/pm-slack-standup/pull/57))

## 2026.8.28 - 2026-08-28

### Fixed

- The release job authenticated with a stored npm token that expired, so publishing stopped while every other gate stayed green ([pm-slack-standup-wu9h](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/issues/pm-slack-standup-wu9h.toon))
- A release run bumped and committed a new version every night while publishing was impossible, because the only externally-failable step runs last ([pm-slack-standup-vfh4](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/issues/pm-slack-standup-vfh4.toon))
- The changelog gate stamps an untagged version with the current date, so its verdict flips every midnight with no commit ([pm-slack-standup-eeo9](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/issues/pm-slack-standup-eeo9.toon))
- Canonicalize complete standup reads on pm CLI 2026.8.21 ([pm-slack-standup-ozic](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/issues/pm-slack-standup-ozic.toon))

### Closed

- Closed: The identity gate deadlocks the one remediation its own failure message prescribes ([pm-slack-standup-yzns](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/issues/pm-slack-standup-yzns.toon))
- Closed: Authorize reachable-history privacy remediation before next release ([pm-slack-standup-github-efbbd7c92737-45](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/issues/pm-slack-standup-github-efbbd7c92737-45.toon))

## 2026.8.17 - 2026-08-17

### Fixed

- The manifest declared a pm CLI floor of 2026.6.7 while peerDependencies required 2026.7.29, so the CLI enforced a weaker minimum than npm ([pm-slack-standup-glnl](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/issues/pm-slack-standup-glnl.toon))

## 2026.8.16 - 2026-08-16

### Fixed

- A quoted final argument makes cmd /s strip the quotes that protect the executable path in the win32 pm launch ([pm-slack-standup-ogys](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/issues/pm-slack-standup-ogys.toon))
- The .cmd shim resolvePmBin selects on win32 cannot be launched by its only caller ([pm-slack-standup-20gw](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/issues/pm-slack-standup-20gw.toon))
- A truncated list-all envelope produces a partial standup that reads as a quiet day ([pm-slack-standup-5q1f](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/issues/pm-slack-standup-5q1f.toon))
- Standup read failure must refuse, not render an empty standup ([pm-slack-standup-011l](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/issues/pm-slack-standup-011l.toon))

### Dependencies

- Bump pm-changelog from 2026.8.6 to 2026.8.9 ([#36](https://github.com/unbraind/pm-slack-standup/pull/36))
- Bump pm-ops from 2026.8.8 to 2026.8.10 ([#37](https://github.com/unbraind/pm-slack-standup/pull/37))
- Bump @types/node from 26.1.2 to 26.2.0 ([#38](https://github.com/unbraind/pm-slack-standup/pull/38))

## 2026.8.14 - 2026-08-14

### Fixed

- Declaring the pm CLI as a runtime dependency gives consumers a second nested copy whenever their host pin differs ([pm-slack-standup-v5q6](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/issues/pm-slack-standup-v5q6.toon))

## 2026.8.10 - 2026-08-10

### Fixed

- The mandatory docstring gate could skip its own scan and still exit zero ([pm-slack-standup-cg85](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/issues/pm-slack-standup-cg85.toon))

### Other

- Adopt the canonical pm-ops docstring gate ([pm-slack-standup-4hk6](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/tasks/pm-slack-standup-4hk6.toon))

### Closed

- Closed: Fix release publish ordering before protected main push ([pm-slack-standup-dwjl](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/issues/pm-slack-standup-dwjl.toon))

## 2026.8.7 - 2026-08-07

### Other

- Gate CI on strict tracked pm project health ([pm-slack-standup-2f0f](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/chores/pm-slack-standup-2f0f.toon))

## 2026.8.4 - 2026-08-04

### Other

- Resolve pm-changelog to the release that derives release dates in UTC ([pm-slack-standup-1sqq](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/chores/pm-slack-standup-1sqq.toon))

## 2026.8.1 - 2026-08-01

### Fixed

- Release commits discard the rebuilt dist, so the git-install path serves the previous version ([pm-slack-standup-cims](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/issues/pm-slack-standup-cims.toon))

### Dependencies

- Bump @types/node from 26.1.1 to 26.1.2
- Bump pm-changelog from 2026.7.27 to 2026.7.28

## 2026.7.31 - 2026-07-31

No changes.

## 2026.7.29 - 2026-07-29

### Added

- Enforce a real coverage gate by running tests against TypeScript sources ([pm-slack-standup-9l8f](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/features/pm-slack-standup-9l8f.toon))

### Other

- Adopt pm-cli 2026.7.29 ([pm-slack-standup-lslq](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/chores/pm-slack-standup-lslq.toon))

## 2026.7.28 - 2026-07-28

### Other

- Adopt pm-cli 2026.7.28 ([pm-slack-standup-40od](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/chores/pm-slack-standup-40od.toon))
- Eliminate the last source any with real SDK handler context types ([pm-slack-standup-m2jv](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/chores/pm-slack-standup-m2jv.toon))

### Closed

- Closed: Fix the output_format service override so it declines unclaimed payloads instead of echoing the command context ([pm-slack-standup-v4tf](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/issues/pm-slack-standup-v4tf.toon))

## 2026.7.27 - 2026-07-27

### Other

- Adopt the pm-cli 2026.7.26 typed authoring SDK, drop the last any-typed shim, and de-binary the source file ([pm-slack-standup-xms9](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/chores/pm-slack-standup-xms9.toon))

## 2026.7.26 - 2026-07-26

### Other

- Enable governance duplicate-detection advisory mode and adopt pm-cli 2026.7.25 ([pm-slack-standup-jl6z](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/chores/pm-slack-standup-jl6z.toon))

## 2026.7.25 - 2026-07-25

### Other

- Adopt --respect-item-release in changelog scripts and bump pm-changelog to 2026.7.24 ([pm-slack-standup-6nwd](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/chores/pm-slack-standup-6nwd.toon))

### Dependencies

- Bump pm-changelog from 2026.7.15 to 2026.7.23 ([#9](https://github.com/unbraind/pm-slack-standup/pull/9))
- Bump @unbrained/pm-cli from 2026.7.22 to 2026.7.24 ([#10](https://github.com/unbraind/pm-slack-standup/pull/10))

## 2026.7.23 - 2026-07-23

### Other

- Adopt pm field-aware merge driver for multi-agent branch-merge safety ([pm-slack-standup-0pxr](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/chores/pm-slack-standup-0pxr.toon))

### Closed

- Closed: Recommend pm merge reconcile (2026.7.22) over raw history-repair in Multi-agent merge safety docs ([pm-slack-standup-dkqk](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/issues/pm-slack-standup-dkqk.toon))

## 2026.7.22 - 2026-07-22

No changes.

## 2026.7.19 - 2026-07-19

### Added

- Hands-on functional test pass 2026-05-29 (real data) ([pm-slack-standup-s1rp](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/features/pm-slack-standup-s1rp.toon))

### Other

- Harden release bun-verify so registry-mirror lag cannot block the GitHub release ([pm-slack-standup-do6k](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/chores/pm-slack-standup-do6k.toon))

## 2026.7.18 - 2026-07-18

### Dependencies

- Bump @unbrained/pm-cli from 2026.7.16 to 2026.7.17 ([#4](https://github.com/unbraind/pm-slack-standup/pull/4))
- Bump pm-changelog from 2026.7.10 to 2026.7.15 ([#3](https://github.com/unbraind/pm-slack-standup/pull/3))
- Bump actions/setup-node from 6 to 7 ([#1](https://github.com/unbraind/pm-slack-standup/pull/1))

## 2026.7.11 - 2026-07-11

### Dependencies

- Bump @unbrained/pm-cli from 2026.7.5 to 2026.7.10
- Bump typescript from 6.0.3 to 7.0.2
- Bump @types/node from 25.9.2 to 26.1.1
- Bump pm-changelog from 2026.7.6 to 2026.7.10
- Bump actions/checkout from 6 to 7

## 2026.7.10 - 2026-07-10

No changes.

## 2026.7.7 - 2026-07-07

### Other

- Ecosystem release readiness pass 2026-07-06 ([pm-slack-standup-u81w](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/tasks/pm-slack-standup-u81w.toon))

## 2026.7.6 - 2026-07-06

### Fixed

- Fix release CI ordering (publish-before-tag) ([pm-slack-standup-izpr](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/tasks/pm-slack-standup-izpr.toon))

### Other

- Align Node engine with pm CLI runtime ([pm-slack-standup-r884](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/tasks/pm-slack-standup-r884.toon))
- Regenerate CHANGELOG after pm close item ([pm-slack-standup-xuty](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/tasks/pm-slack-standup-xuty.toon))

## 2026.6.14 - 2026-06-14

No changes.

## 2026.6.13 - 2026-06-13

No changes.

## 2026.6.12 - 2026-06-12

### Added

- Round-trip-safe stdout export, documented export flags, multi-snapshot history (--history-dir / --compare <dir\>) ([pm-slack-standup-39h9](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/features/pm-slack-standup-39h9.toon))
- Configurable Up Next count, milestone grouping, --since warning + friendly export errors ([pm-slack-standup-dc4i](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/features/pm-slack-standup-dc4i.toon))

### Other

- Align pm-slack-standup with pm CLI 2026.6.12 release readiness ([pm-slack-standup-7ikg](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/tasks/pm-slack-standup-7ikg.toon))

## 2026.6.10-1 - 2026-06-10

No changes.

## 2026.6.10 - 2026-06-09

No changes.

## 2026.6.9 - 2026-06-09

### Added

- Add --compare standup trend deltas ([pm-slack-standup-o59l](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/features/pm-slack-standup-o59l.toon))

## 2026.6.8 - 2026-06-08

### Other

- Full-cycle hardening wave: pm-slack-standup ([pm-slack-standup-3bae](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/tasks/pm-slack-standup-3bae.toon))

## 2026.6.7 - 2026-06-07

### Added

- Render blocker context and stale blocked work in standups ([pm-slack-standup-nspi](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/features/pm-slack-standup-nspi.toon))

### Other

- PM ecosystem production-readiness sweep 2026-06-07 ([pm-slack-standup-diqb](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/tasks/pm-slack-standup-diqb.toon))
- Harden release readiness checks ([pm-slack-standup-9bl1](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/chores/pm-slack-standup-9bl1.toon))
- Align package dependencies to pm CLI/SDK 2026.6.6 ([pm-slack-standup-iv4f](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/chores/pm-slack-standup-iv4f.toon))

## 2026.6.5 - 2026-06-05

No changes.

## 2026.6.4-1 - 2026-06-04

### Added

- preflight: fail-fast Slack-credential gate for standup post path ([pm-slack-standup-qnkp](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/features/pm-slack-standup-qnkp.toon))

## 2026.6.4 - 2026-06-04

### Added

- Blocker inference, yesterday/today split, multi-channel, fallback-to-stdout, custom section labels ([pm-slack-standup-8s6b](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/features/pm-slack-standup-8s6b.toon))

## 2026.6.3 - 2026-06-02

### Added

- Add --days relative date window alongside --since ([pm-slack-standup-5sow](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/tasks/pm-slack-standup-5sow.toon))
- Add --sections selection/ordering with dedicated Blocked section ([pm-slack-standup-jimx](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/tasks/pm-slack-standup-jimx.toon))
- Add --group-by sprint and type (extend assignee/status) ([pm-slack-standup-f4m6](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/tasks/pm-slack-standup-f4m6.toon))
- Add --format slack\|blockkit\|markdown\|plain unified output ([pm-slack-standup-dgyy](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/tasks/pm-slack-standup-dgyy.toon))
- Deep feature expansion: multi-format output, grouping, sections, date windows ([pm-slack-standup-h64p](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/features/pm-slack-standup-h64p.toon))

### Other

- Keep slack message text byte-identical; --format governs printed output only (blockkit JSON no longer always dumped in dry-run) ([pm-slack-standup-rttw](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/decisions/pm-slack-standup-rttw.toon))
- Block Kit schema: single header (150ch), one mrkdwn section per bucket (3000ch truncation), divider + context footer ([pm-slack-standup-rpty](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/decisions/pm-slack-standup-rpty.toon))
- Export pure helpers + node:test unit suite (formatters/grouping/window) ([pm-slack-standup-uf4j](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/tasks/pm-slack-standup-uf4j.toon))
- Missing-creds real post -\> CommandError (exit 1); no network in dry-run ([pm-slack-standup-m9ze](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/tasks/pm-slack-standup-m9ze.toon))

## 2026.6.2 - 2026-06-02

### Added

- Block Kit standup + standup export exporter + grouping/window/mention flags ([pm-slack-standup-ddta](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/features/pm-slack-standup-ddta.toon))

## 2026.6.1 - 2026-06-01

### Fixed

- standup threw plain Error (no exitCode) → runtime double-invocation ([pm-slack-standup-uyr9](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/issues/pm-slack-standup-uyr9.toon))

## 2026.5.31 - 2026-05-31

No changes.

## 2026.5.30 - 2026-05-30

### Other

- Production-readiness audit 2026-05-28 ([pm-slack-standup-uqdb](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/tasks/pm-slack-standup-uqdb.toon))

## 2026.5.29 - 2026-05-29

### Fixed

- Missing-webhook failure returns error object and exits 0 (wrong exit code) ([pm-slack-standup-xk28](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/issues/pm-slack-standup-xk28.toon))

### Other

- dry-run / include-done flags ignored due to kebab-case option read (option normalization) ([pm-slack-standup-ro6d](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/tasks/pm-slack-standup-ro6d.toon))

## 2026.5.28 - 2026-05-28

### Added

- Add publish retry + provenance fallback to release workflow ([pm-slack-standup-5yh1](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/tasks/pm-slack-standup-5yh1.toon))

## 2026.5.27 - 2026-05-27

### Added

- Add bun-install verification to release workflow ([pm-slack-standup-rexb](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/tasks/pm-slack-standup-rexb.toon))

## 2026.5.26 - 2026-05-26

### Fixed

- ci: fix release workflow step ordering ([pm-slack-standup-1k0o](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/tasks/pm-slack-standup-1k0o.toon))

### Other

- Release readiness hardening for pm-slack-standup ([pm-slack-standup-i5h1](https://github.com/unbraind/pm-slack-standup/blob/main/.agents/pm/tasks/pm-slack-standup-i5h1.toon))
