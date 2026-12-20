# AGENTS.md — engineering workflow for AI agents and contributors

This file is the permanent, provider-independent instruction set for any AI coding agent
(GitHub Copilot CLI, Claude Code, Codex, Kiro, …) or human working on ZE Browser. The owner
gives short instructions; you are responsible for retrieving all context described here.

## 1. Start of every session (mandatory)

1. Read this file in full.
2. Read [PRODUCT.md](PRODUCT.md) in full — vision, scope and **owner decisions** (they override
   references and generic briefs).
3. Read [REQUIREMENTS.md](REQUIREMENTS.md) in full — mandatory product-wide requirements.
4. Read the architecture overview [ARCHITECTURE.md](ARCHITECTURE.md) (layers, contracts, where
   things are), the [long-term engineering principles](#13-long-term-engineering-principles) and,
   before adding anything, the [extension guide](docs/development/EXTENDING.md); skim the relevant
   [decision records](docs/decisions/).
5. Review the Definition of Done (section 10).
6. Read [docs/development/HANDOFF.md](docs/development/HANDOFF.md) and inspect unfinished work:
   `git status`, `git log --oneline -15`, open branches/PRs, project items *In Progress*, progress
   notes in issue comments.
7. Retrieve the assigned issues with `gh` (section 6), including comments and dependencies.
8. Read the relevant specs in `openspec/specs/` and open changes in `openspec/changes/`.
9. Investigate the affected code and its tests before changing anything.
10. Check relevant decisions and history (`docs/decisions/`, `git log -- <path>`, CHANGELOG).
11. Do an impact analysis: which modules, data formats, tests and documents are affected.

Global requirements always apply; feature documentation is read selectively. Never rely on
memory of previous conversations — everything needed is in the repository and on GitHub.

## 2. Where things live (single backlog)

| What | Where |
|---|---|
| Backlog items, bugs, ideas, decisions | GitHub Issues in `sidexhustle/ZEBrowser` (issue number = permanent ID) |
| Status, priority, module, versions | GitHub Project **ZE Browser** — https://github.com/users/sidexhustle/projects/3 |
| Category | Labels `type:*` (feature, bug, improvement, maintenance, research, docs, security, tech-debt, idea); `decision`, `regression` |
| Target version | Issue **milestone** (v0.1 … v1.4.1) |
| Dependencies | Native issue relationships: **blocked by** / **blocking**, sub-issues |
| Detailed engineering specs and task lists | OpenSpec: `openspec/changes/<change>/` (proposal, design, tasks, spec deltas) |
| Permanent requirements and decisions | Repository Markdown (this file, PRODUCT, REQUIREMENTS, ARCHITECTURE, CHANGELOG) |
| Owner-facing information and user guide | GitHub Wiki page **ZE Browser** — the only page the owner reads (see section 14) |
| Implementation history | Commits and pull requests that reference issues (`Fixes #12` only when the owner has accepted; otherwise `Refs #12`) |

Do not introduce another task system or a parallel backlog.

**History:** the repository was started fresh on 2026-12-20 with version 1.4.1. Issues **#1–#88**
are closed records of the earlier work, imported in their original numbering (titles, descriptions,
labels and milestones; their discussion was not imported), so every `#N` in the documentation still
points to the right item. Releases before 1.4.1 are not published here; the CHANGELOG lists them.

## 3. Project fields and their meaning

| Field | Values / rule |
|---|---|
| Status | Waiting for Owner · Idea · Backlog · Ready · In Progress · Verification · Blocked · Done · Released · Cancelled |
| Priority | P0 critical for the current milestone · P1 important for daily use · P2 useful · P3 optional/future (business importance, not technical order) |
| Module | Accounts, Sidebar & UI, Navigation & Tabs, Web Platform, Performance, Privacy & Adblock, Settings, Backup & Compatibility, Distribution, Engineering, Documentation |
| Audience | Owner (shown on the owner's dashboard) · Engineering (internal) |
| Complexity | S, M, L, XL (split XL before starting) |
| Released Version | Set **only** when the work is in a published release |
| Verification Status | Not started · Automated tests pass · Owner testing · Accepted · Failed |
| OpenSpec Reference | Path of the OpenSpec change, e.g. `openspec/changes/add-account-sessions` |
| Risk Level | Low · Medium · High |

Status rules:
- **Ready** means approved by the owner. Do not start Backlog/Idea items unless the owner asks.
- Set **In Progress** when you start, **Verification** when implementation and tests exist,
  **Waiting for Owner** when acceptance or a decision is needed.
- Only the owner accepts: **Done** requires owner acceptance (Verification Status = Accepted).
- **Released** only after the work is in a published GitHub Release; also set Released Version
  (a new version option is added as described in docs/releases/README.md, keeping existing option ids).
- Closing an issue does not mean released. The built-in "Item closed" and "Pull request merged"
  project workflows are disabled on purpose; set Status explicitly.
- Items with an **empty Status** are new owner submissions: triage them (labels, Module, Priority
  proposal, milestone, Audience, dependencies) and set Status Idea, Backlog or Waiting for Owner.
- Removed functionality keeps Status Released and gets the label `retired`.

Project views (all tables except the Engineering Board):

| View | Filter |
|---|---|
| ⭐ Product Dashboard (the owner's view) | `-status:Released,Cancelled -audience:Engineering` |
| Engineering Board (board, columns by Status) | `-status:Idea,Released,Cancelled` |
| Ready for Development | `status:Ready` |
| Dependencies and Blockers | `is:blocked -status:Done,Released,Cancelled` |
| Bugs and Regression | `label:"type:bug",regression -status:Done,Released,Cancelled` |
| Roadmap | `-status:Released,Cancelled` |
| Verification | `status:Verification,"Waiting for Owner"` |
| Released Features | `status:Released -audience:Engineering` |
| All Items | — |

**Recreating the project** (for example after a move of the repository): a **private** user
project `ZE Browser` of `sidexhustle`, linked to the repository, with the fields above
(single-select fields with exactly the listed options; Released Version: v0.1–v0.5, v1.0–v1.4,
v1.4.1; OpenSpec Reference is a text field), the views above, and only the workflow "Auto-add
sub-issues to project" enabled. A new project starts with "Item closed", "Pull request merged",
"Pull request linked to issue" and "Auto-close issue" enabled: delete them (`deleteProjectV2Workflow`;
the API cannot switch workflows off) **before** adding items — otherwise "Item closed" overwrites
the Status of closed issues with Done. Add the issues: closed records get Status Released (closed as
completed) or Cancelled (closed as not planned) and Released Version from their milestone. Then add
`projects: ['sidexhustle/<number>']` to the issue forms in `.github/ISSUE_TEMPLATE/` so new issues
are added automatically.

## 4. Mandatory workflow

1. Read the mandatory instructions (section 1).
2. Read the product-wide requirements in full.
3. Inspect the repository and unfinished work (`git status`, open branches/PRs, items In Progress,
   progress notes in issue comments).
4. Retrieve the assigned issues with `gh` (section 6), including dependencies.
5. Review relevant OpenSpec specifications; create or update an OpenSpec change for non-trivial
   work (new behaviour, architecture, data format, more than a few files).
6. Analyse affected modules and dependencies; **do not start an item whose blocking issues are open**
   — report it instead.
7. Identify potential regressions and the tests that protect against them.
8. Update the project: Status = In Progress (and assignee) when work begins.
9. Implement exactly the approved scope. Never silently expand scope; propose extras as new
   issues (Status Idea or Backlog).
10. Run the relevant automated tests (and lint/type-check/build).
11. Update affected documentation (ARCHITECTURE, CHANGELOG `[Unreleased]`, specs, and the wiki page
    when users would notice the change — section 14).
12. Record verification evidence and limitations in an issue comment (tests run, screenshots, known gaps).
13. Keep the project accurate: Status, Verification Status, OpenSpec Reference, linked PR.
14. If interrupted, leave a progress note comment: done so far, next step, open questions,
    branch name — so any agent can resume.

Never rewrite working architecture without a demonstrated requirement and owner approval.
Never mark anything accepted or released on your own.

## 5. Short owner instructions

| Owner says | You do |
|---|---|
| "Implement #1, #2 and #5" | Retrieve the issues and dependencies, decide the order, implement, verify, report |
| "Fix #42" | Reproduce, fix, add a regression test, verify |
| "Continue unfinished work" | Find In Progress items and progress notes; resume |
| "Complete the next approved milestone" | Take Ready items of the lowest open milestone in priority order, respecting dependencies |
| "Investigate all critical bugs" | Open `type:bug` items with P0/P1; reproduce and report findings |
| A new idea/bug with only a title | Refine it: labels, Module, Priority proposal, acceptance criteria, dependencies; set Waiting for Owner if a decision is needed |

## 6. Working with GitHub (`gh`)

Requires `gh` authenticated with scopes `repo` and `project`.

```bash
gh issue view 12 -R sidexhustle/ZEBrowser --comments              # issue + discussion
gh issue list -R sidexhustle/ZEBrowser --milestone "v0.2 — Core Multi-Account Browser"
gh project item-list 3 --owner sidexhustle --format json --limit 500  # items with field values
gh project field-list 3 --owner sidexhustle --format json             # field and option IDs
gh project item-edit --project-id <PROJECT_ID> --id <ITEM_ID> --field-id <FIELD_ID> --single-select-option-id <OPTION_ID>
gh api graphql -f query='query{repository(owner:"sidexhustle",name:"ZEBrowser"){issue(number:12){blockedBy(first:20){nodes{number title state}} blocking(first:20){nodes{number}}}}}'
```

New issues created through the issue forms are added to the project automatically; issues
created otherwise must be added with `gh project item-add 3 --owner sidexhustle --url <issue-url>`.

## 7. Issue structure

Significant items use: Description · User Story · Expected Behavior · Acceptance Criteria
(checkboxes, incl. failure cases and persistence) · Edge Cases · Dependencies · Impact Analysis ·
Out of Scope · Verification · Open Questions. Minor bugs, ideas and quick tasks may be short.
Keep implementation detail in OpenSpec, not in issues. Public content only: no secrets,
personal paths, account names or credentials.

## 8. OpenSpec

- Set `OPENSPEC_TELEMETRY=0` (the project sends no usage data anywhere).
- CLI: `npx @fission-ai/openspec@2.4.1 <command>` (`list`, `list --specs`, `show`, `validate --strict`,
  `new change`, `archive`). Workflow skills for agents are in `.agents/skills/`; `.claude/skills/` and
  `.kiro/skills/` are links to them. Git on Windows (`core.symlinks=false`) checks those links out as
  small text files: run `npx @fission-ai/openspec@2.4.1 update` once in such a checkout to repair them.
- Current behaviour lives in `openspec/specs/<capability>/spec.md` (requirements with testable scenarios).
- Use a change (`openspec/changes/<verb-noun>/`: proposal with issue numbers, design if needed,
  tasks, spec deltas) for new behaviour, behaviour changes, architecture or data-format changes.
  Trivial fixes that keep behaviour need no change, only a regression test.
- `openspec validate --strict` before implementing and before archiving.
- Archive a change when it is **implemented and verified** so the specs describe the actual
  behaviour; owner acceptance is tracked separately in GitHub (Waiting for Owner → Done).
  Never archive unfinished work. If OpenSpec is unavailable, keep the same structure in Markdown.

## 9. Environment and commands

- The app is a Windows program. Run Node.js/npm/Electron with **Windows-native Node.js 24+**.
  From WSL use the wrapper: `scripts/win-npm.sh run <script>`. Never run Linux `npm install` in
  this folder (no mixed `node_modules`). Git, `gh` and OpenSpec work from WSL or Windows.
- npm 11 blocks dependency install scripts unless approved in `package.json` → `allowScripts`
  (`npm install-scripts approve <pkg>`). Electron downloads its binary on demand:
  `node node_modules/electron/install.js` (done by `npm run setup`).

| Command | Purpose |
|---|---|
| `npm run setup` | Install locked dependencies + Electron runtime |
| `npm run dev` | Desktop app with hot reload (data in `.local/dev-data`) |
| `npm run dev:ui` | UI only, in a browser, with synthetic accounts (mock mode) |
| `npm run verify` | Formatting, lint + boundaries, types, unit, integration, e2e, UI tests (must pass before every commit) |
| `npm run test` / `test:integration` / `test:e2e` / `test:security` / `test:ui` | Individual suites |
| `npm run test:performance` | Benchmark with 30 synthetic accounts → `docs/benchmarks/` |
| `npm run capture:desktop` | Local screenshots of the real app for review → `docs/screenshots/` (git-ignored, never published) |
| `npm run package -- --smoke-test` | Portable folder + ZIP/manifest/checksums in `release/verified/`, smoke-tested |
| `npm run verify:release` | Early data/PowerShell guards, all checks, real portable update tests and package smoke test |
| `npm run release:verify` | ZIP/manifest/checksum validation; `-- --for-publication` requires clean stable-source artifacts |
| `npm run db:generate -- --name <change>` | New SQL migration from `schema.ts` (see docs/architecture/persistence.md) |
| `Build-Portable.bat` | One-click build for the owner |

## 10. Definition of Done

A change is engineering-complete only when:
- the expected behaviour is implemented and the acceptance criteria were evaluated;
- relevant automated tests exist and pass (`npm run verify`), including a regression test for every bug;
- integration with the real desktop app is verified (end-to-end test or documented manual check);
- global requirements, data compatibility (migrations, backup format, fixtures) and security were considered;
- documentation reflects the actual behaviour (specs, ARCHITECTURE, README, CHANGELOG `[Unreleased]`);
- limitations are reported in the issue; GitHub status is accurate; the project still builds.

Compilation alone is not done. A mock is not a feature. A documented feature is not an implemented
feature. A test that has not been run has not passed.

## 11. Architecture and testing rules (summary)

- Layers and allowed dependencies are enforced by `.dependency-cruiser.cjs` (see ARCHITECTURE.md):
  `core` is pure; `modules` are platform-independent and talk to Electron/SQLite only through ports;
  `infrastructure` implements ports; `bootstrap` wires everything; `renderer` uses only `window.ze`.
- Every UI→main message is declared and validated in `src/core/ipc/contract.ts`.
- Database changes: edit `schema.ts`, generate a migration, never edit released migrations, add a
  historical fixture (`tests/fixtures/database/`) for every released schema.
- Tests use synthetic data and the local test site only — never real websites or accounts. Do not
  weaken or delete tests to make them pass; prefer observable behaviour over mocked internals.
- Keep the repository free of personal data and of reference-application code or assets.

## 12. Branches, commits and releases

- Work on `develop` or a feature branch; `main` changes only through a pull request with passing CI.
  Merge it yourself only when the owner's instruction covers it (for example "complete and release
  vX", or an explicit merge permission); otherwise leave the pull request for the owner. Prefer a
  merge commit so `develop` stays an ancestor of `main`.
- Small commits referencing issues (`Refs #12`, or `Fixes #12` once accepted); include the
  Co-authored-by trailer of the agent if any.
- Keep [docs/development/HANDOFF.md](docs/development/HANDOFF.md) current at checkpoints.
- Never mark anything accepted, done or released on the owner's behalf unless the owner delegated
  that decision explicitly; record the delegation in the issue.
- Packaging generates `release/verified/`; never delete the entire `release` or `dist` roots.
  A used target's data or unknown files must stop replacement. Keep real user profiles separate
  from the disposable portable fixtures.
- **Releasing:** follow the *Release checklist* in [docs/releases/README.md](docs/releases/README.md)
  (when to release, version number, tag → Release workflow → draft check → publish →
  `npm run release:check-live` → wiki → issues, project fields, milestone). Changes the owner
  notices are released as soon as they are merged (owner decisions 2026-12-19/20 in PRODUCT.md);
  documentation-, test- and tooling-only changes are merged without a release.

## 13. Long-term engineering principles

Owner instruction (2026-12-19). ZE Browser evolves incrementally over many years and many
generations of AI agents. Each principle names the mechanism that enforces it — use the mechanism,
do not work around it.

### Architectural stability
- Preserve the existing architecture unless a demonstrated problem justifies a change.
- Prefer incremental improvements over large rewrites; never rewrite working functionality only
  because another implementation is possible.
- Avoid unrelated refactoring during feature development.
- Major architectural changes need owner approval and a decision record (`docs/decisions/`).

### Modularity and extensibility
- Follow SOLID, KISS and YAGNI; keep high cohesion, low coupling and explicit responsibilities.
- Communicate through documented public contracts: UI ↔ main only through
  `src/core/ipc/contract.ts`; application logic ↔ platform only through ports
  (`src/modules/workspace/ports.ts`).
- No circular dependencies and no layer violations: enforced by `.dependency-cruiser.cjs` in
  `npm run lint` (fails CI).
- Isolate infrastructure and external dependencies in `src/infrastructure`; keep `core` and
  `modules` free of Electron, Node.js and React.
- Avoid abstractions for hypothetical features. (Optional features do not need to be switchable or
  removable — owner decision of 2026-12-19.)
- How to add a feature in the right place: [docs/development/EXTENDING.md](docs/development/EXTENDING.md).

### Feature development
- Investigate existing functionality, affected modules and behavioural dependencies first.
- Reuse existing capabilities; minimise changes outside the feature's responsibility.
- Preserve existing behaviour unless the change is explicit (OpenSpec delta).
- Add regression tests for the affected functionality (unit for rules, end-to-end for behaviour
  across the boundary, security tests for anything that accepts input from websites or files).

### Data compatibility
- Preserve user data across upgrades: migrations only through `schema.ts` + `npm run db:generate`;
  never edit a released migration; add a historical fixture for every released schema.
- Keep backups from every released version importable (`tests/fixtures/backups`).
- Never silently discard user data; ask, keep a copy, or refuse (see
  [docs/architecture/persistence.md](docs/architecture/persistence.md)).

### AI independence
- Keep all knowledge in version-controlled documentation (this file, specs, decision records,
  handoff); never rely on memory of previous conversations.
- Depend on no specific AI provider (`CLAUDE.md`, `.github/copilot-instructions.md` only point here).
- Keep decisions and their rationale discoverable (decision records, OpenSpec proposals, issues).
- Keep builds reproducible (lockfile, `npm run setup`) and verification automated
  (`npm run verify`, `npm run verify:release`, CI on Windows).

## 14. The owner's wiki page

The owner reads only the wiki page **ZE Browser**
(<https://github.com/sidexhustle/ZEBrowser/wiki/ZE-Browser>): what the product is, how to download,
use, update and troubleshoot it, and its current status. Repository Markdown is for agents and
contributors.

- The wiki is a separate Git repository: `git clone https://github.com/sidexhustle/ZEBrowser.wiki.git`;
  edit `ZE-Browser.md` (keep `Home.md` pointing to it) and push to `master`.
- Update it in the same piece of work whenever users would notice a change (new feature, changed
  setting, new release, known problem). Plain language, no code, no personal data and **no
  images or screenshots** (owner decision 2026-12-20).
- Keep its *Status and releases* section in sync with GitHub Releases and the project board.

