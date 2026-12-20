# Tasks

- [x] Dedicated in-memory `ze-updates` session with a per-hop request filter and redirect following; connection failures before any response are still retried once.
- [x] Download inactivity limit (60 s without data) instead of the fixed 5-minute limit; portable E2E: a stalled download is stopped with the Update.bat hint, a download slower than the (test) limit but steady is not.
- [x] Pure `isTrustedUpdateUrl` with unit tests (HTTPS only, no credentials or ports, fixed API URL, this repository's release downloads, GitHub's download CDN).
- [x] Release test server redirects downloads like GitHub; E2E test for an untrusted redirect (refused before contact) followed by a successful check; red check with the v1.0.0 updater.
- [x] Version 1.0.1, CHANGELOG and release notes; the repository copy of the v1.0.0 notes says it is superseded.
- [x] `npm run release:check-live` (tests/live): a build of this source labelled 0.0.1 updated itself from the published v1.0.0 through the real GitHub download CDN; documented as the post-publication check.
