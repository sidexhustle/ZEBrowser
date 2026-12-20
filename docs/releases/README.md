# Portable release procedure

This is the release workflow for #62. Preparing a build does **not** approve, merge or publish it.
The owner must accept the functionality and approve the release source first — or have delegated
that decision explicitly (record the delegation in PRODUCT.md and the release notes).

## When to release, and which version

- **Release every change the owner will notice** (feature, fix, changed text or behaviour) once it
  is merged — the owner expects finished work to reach a published release without being asked
  (PRODUCT.md, owner decisions 2026-12-20). Documentation-, test- or tooling-only changes need no
  release; merge them to `main` and keep the version.
- Version (`MAJOR.MINOR.PATCH`): **PATCH** for fixes only (1.0.0 → 1.0.1), **MINOR** for new or
  changed features that keep all data and backups compatible (1.1.0 → 1.2.0), **MAJOR** only if
  older data could no longer be opened or imported (never planned; ask the owner first).
- One GitHub **milestone** per minor version (e.g. "v1.2 — …"); patch fixes go into the milestone
  of the version they fix. Close the milestone after the release.

## Release checklist (end to end)

Copy this list into the pull request and tick it. Commands are for WSL with the repository at
`/mnt/c/dev/ZEBrowser` (npm through `scripts/win-npm.sh`); the same works from Windows.

1. **Issue** for the work in the GitHub Project (AGENTS.md § 5–7), milestone of the target version.
2. **OpenSpec** change validated (`--strict`), implemented, tested and **archived** before the
   release pull request, so `openspec/specs/` describes the released behaviour.
3. **Version and notes** on the branch: `npm version X.Y.Z --no-git-tag-version`; CHANGELOG
   `[X.Y.Z] — date` (plain language, issue numbers); `docs/releases/notes/vX.Y.Z.md` copied from
   the previous notes with the placeholders `__ZIP_SHA__`, `__COMMIT__`, `__RUN_URL__` kept;
   HANDOFF updated; screenshots regenerated (`npm run capture:desktop`) when the UI changed.
4. **Verify locally:** `npm run verify:release` must pass (all stages).
5. **Pull request** to `main` (`Fixes #N` in the body), wait for CI, merge with a merge commit
   (`gh pr merge N --merge --delete-branch`).
6. **Sync develop:** `git checkout develop && git pull --ff-only && git merge --ff-only origin/main
   && git push origin develop` — `develop` must stay identical to or ahead of `main`.
7. **Tag** the merge commit: `git tag -a vX.Y.Z <main-commit> -m "ZE Browser X.Y.Z"` and
   `git push origin vX.Y.Z`. The Release workflow starts (`gh run list --limit 3`).
8. **Check the draft** when the workflow succeeded:
   `gh release download vX.Y.Z -D <tmp>` → `sha256sum -c SHA256SUMS` (both OK) → the manifest's
   `source.commit` is the tagged commit and `source.dirty` is `false` → the notes contain no `__`
   placeholder (`gh release view vX.Y.Z --json body`).
9. **Publish:** `gh release edit vX.Y.Z --draft=false --latest`; confirm with
   `gh api repos/sidexhustle/ZEBrowser/releases/latest --jq .tag_name`.
10. **Prove it on Windows:** `npm run release:check-live` (an old build updates itself from the
    published release through the real GitHub). Optionally record the result in the release notes.
11. **Wiki** (AGENTS.md § 14): the *Current version* line, a new first row in *Status and releases*
    (the previous row's link becomes "Release notes"), and the user guide for the change.
12. **Project and issues:** close each issue with a comment linking the release and saying what
    the user can now do; set Status **Released**, **Released Version** (below), Verification Status
    **Automated tests pass** (**Accepted** only after the owner accepted, or under an explicit
    delegation), OpenSpec Reference = the archived change. Close the milestone. No open pull requests.

### GitHub Project fields from the command line

Project **ZE Browser** of `sidexhustle` (`gh project list --owner sidexhustle` shows its number;
`gh project field-list <number> --owner sidexhustle --format json` shows the ids).
Set a field with `gh project item-edit --project-id <project> --id <item> --field-id <field>
--single-select-option-id <option>` (or `--text` for OpenSpec Reference); find the item with
`gh project item-list <number> --owner sidexhustle --format json --limit 500`.

**A new Released Version** (e.g. `v1.3`) is an option of that single-select field. Add it with the
GraphQL mutation `updateProjectV2Field(input: { fieldId, singleSelectOptions: [...] })` and pass
**every existing option with its `id`**, `name`, `color` and `description` plus the new one without
an id — options sent without their id are recreated and the values of existing items are lost.
Snapshot the items' values first and compare afterwards (done this way for v1.1 and v1.2).

## If something goes wrong

- **Release workflow fails before publication:** read the failing step (`gh run view <id> --log-failed`),
  fix it through a pull request, then delete the draft and the tag (`gh release delete vX.Y.Z --yes`,
  `git push origin :refs/tags/vX.Y.Z`, `git tag -d vX.Y.Z`) and tag the new merge commit with the
  same version. Allowed only while nothing was published.
- **A published release is broken:** never replace its files. Fix it, release a new PATCH version,
  then prepend a "Superseded by X.Y.Z" note (what is broken, how to update) to the broken release's
  notes on GitHub and in `docs/releases/notes/` (done for 1.0.0 → 1.0.1, see CHANGELOG). If its in-app update
  cannot reach the fix, say how to update by hand (drag the ZIP onto `Update.bat`).

## Before preparing a release

- Confirm the owner requested or accepted the scope (or a recorded delegation covers it) — see
  *When to release* above.
- Check `npm audit` against [docs/security/dependencies.md](../security/dependencies.md) and repeat a
  security review after larger changes ([last review](../security/review-2026-12-19.md)).
- Use an owner-approved commit on `main`; never publish directly from unreviewed `develop`.
- Choose a stable version such as `1.0.0`; development versions such as `1.1.0-dev` are not stable releases.
- Update `package.json`, the lockfile, CHANGELOG and the release notes in a reviewed pull request.
- Keep database migrations immutable and run the historical database and backup fixtures.

Version numbers are independent: the application version, database schema version and
configuration-backup version need not change together.

## Standard path: the Release workflow

Releases are built on a clean GitHub-hosted Windows runner by
[`.github/workflows/release.yml`](../../.github/workflows/release.yml), so every release is
reproducible from its tag and records its exact source commit.

1. On `develop`: set the version (`npm version X.Y.Z --no-git-tag-version`), move the CHANGELOG
   `[Unreleased]` entries to `[X.Y.Z] — date`, and add the release notes
   `docs/releases/notes/vX.Y.Z.md` (copy the previous notes; keep the placeholders `__ZIP_SHA__`,
   `__COMMIT__` and `__RUN_URL__`, which the workflow fills in).
2. Run `npm run verify:release`, open a pull request to `main`, wait for CI, merge (merge commit).
3. Tag the merge commit on `main` and push the tag:
   `git tag -a vX.Y.Z <main-commit> -m "ZE Browser X.Y.Z"` and `git push origin refs/tags/vX.Y.Z`.
4. The workflow checks that the tag matches `package.json`, runs the full release verification,
   runs `npm run release:verify -- --for-publication` and creates a **draft** release with the ZIP,
   manifest and `SHA256SUMS`.
5. Download the draft's assets again and check them against `SHA256SUMS`; read the notes.
6. Publish: `gh release edit vX.Y.Z --draft=false --latest`.

## Local build (fallback)

Use Windows Node.js 24 or newer and the committed lockfile. From WSL run npm with
`scripts/win-npm.sh`. Git must be on the Windows `PATH`; otherwise the manifest cannot record the
source commit and `--for-publication` refuses the artifacts.

1. Start from a clean checkout of the approved source commit.
2. Run `npm run setup` to install the locked dependencies and Electron runtime.
3. Run **`npm run verify:release`**. Keep its actual test results and the source commit as release evidence.
4. Verify the generated ZIP, release manifest and checksums with `npm run release:verify -- --for-publication`.
5. Extract the ZIP into a writable folder outside the repository. Start it without Node.js or a
   development server, including from a path containing spaces and non-ASCII characters.
6. Verify a portable update using a disposable existing configuration and website-session fixture.
   Account names, ordering, preferences and existing website data must survive.
7. Review the package contents: no personal data, test website, test accounts, credentials,
   development server or reference-repository files.
8. Confirm unsupported newer database/backup versions are refused without resetting data.
9. Record unresolved limitations; unsigned builds must disclose the Windows SmartScreen warning.

Artifacts are generated in `release/verified/`. The build refuses to replace that target if it
contains a used application's data or unknown files. Other `release/` and `dist/` contents are
never recursively deleted. Move a used target outside the build directory and use its `Update.bat`.

## Release artifacts

For version `1.0.0`, attach the generated files together:

| File | Purpose |
|---|---|
| `ZE-Browser-1.0.0-portable-win-x64.zip` | Portable Windows application |
| `ZE-Browser-1.0.0-release.json` | Version, platform, architecture, artifact name, size and SHA-256 |
| `SHA256SUMS` | Human-readable checksums for the ZIP and manifest |

A checksum detects corruption; it is **not** a publisher signature. The application accepts
updates only from this repository over HTTPS and checks the release metadata before replacement.

## After publication

1. Verify the public release API exposes the new stable release and its assets
   (`gh api repos/sidexhustle/ZEBrowser/releases/latest`), then run `npm run release:check-live`
   on Windows: it builds this source as version 0.0.1 and lets it find, download (through GitHub's
   real CDN redirect), verify and install the published release. The fixture server of the normal
   tests cannot prove GitHub's behaviour — v1.0.0 passed every local test but could not download
   from GitHub (fixed in 1.0.1). If the check fails, fix it and publish a new patch version.
2. Update GitHub Project **Released Version** and Status = **Released** only for accepted
   functionality actually included in this published build; close those issues with a link to the
   release. A merged PR or closed issue is not proof of release.
3. Update the *Status and releases* section of the wiki page (AGENTS.md § 14).
4. On `develop`, set the next development version (for example `X.Y+1.0-dev`) with the first change.

Never replace published artifact contents silently. A correction needs a new version and release.

## Release record

Keep the source commit, tag, checksum values, CI URL, verification results, known limitations and
owner approval in the release notes or linked release issue. Do not create another backlog.
