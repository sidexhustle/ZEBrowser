# Proposal

## Why

The in-app update of v1.0.0 cannot download from the real GitHub Releases. GitHub answers every
release download (`github.com/<owner>/<repo>/releases/download/…`) with a 302 redirect to its
download CDN (`release-assets.githubusercontent.com`). The updater followed redirects manually with
Electron's `net.fetch(…, { redirect: 'manual' })`, which in Electron 45 rejects with
"Redirect was cancelled" instead of returning the redirect, so Check for updates failed with
"Could not check GitHub Releases". The local release test server never redirected, so the tests
did not notice. Found by an end-to-end probe against the published v1.0.0 release. Issue: #74.

## What Changes

- Update requests run in a dedicated in-memory session (`ze-updates`: no cookies, no cache, no
  account data) and follow redirects; a request filter on that session refuses every address that
  is not the fixed release API, a download of the official repository's releases or GitHub's
  download CDN over HTTPS — for the first request and for every redirect hop — before it is
  contacted. This filter is the only check of redirect targets (Electron's session fetch does not
  report the final address). A refused hop reports "GitHub redirected the update to an untrusted
  source" and is not retried.
- The download no longer has a fixed 5-minute limit, which a 159 MB release cannot meet below
  about 4 Mbit/s (unnoticed while 1.0.0 could not download at all; found by the code review). It
  stops only when no data arrives for 60 seconds, with a message that suggests trying again or
  Update.bat.
- The trusted-address rule is a pure function in `src/core/domain/releases.ts` with unit tests.
- The local release server redirects downloads to a CDN path like GitHub does, and a new scenario
  redirects to an untrusted origin; a red check proved the old updater fails against it exactly as
  on GitHub.
- `npm run release:check-live` (opt-in, needs the internet): builds this source as version 0.0.1 and
  updates it from the latest published release through the real GitHub. It is the post-publication
  check in docs/releases/README.md, because the fixture server cannot prove GitHub's behaviour.
- Release 1.0.1. The v1.0.0 release notes (repository copy, and the published release page once 1.0.1
  is out) say it is superseded and that 1.0.0 users update once with Update.bat.

## Capabilities

### Modified Capabilities
- `portable-distribution`: new requirements "Trusted update addresses" (CDN redirects followed, every
  hop checked) and "Update downloads tolerate slow connections".
