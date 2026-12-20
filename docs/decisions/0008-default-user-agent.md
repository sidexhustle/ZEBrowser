# 0008. Default Electron user agent, no identity masking

- **Status:** Accepted — decided 2026-12-19 under the owner's delegation to complete v1.0 ([#64] closed)
- **Date:** 2026-12-19
- **Related:** [#64]; REQUIREMENTS 17a

## Context

Electron's default user agent contains the usual Chrome tokens plus the application name and
`Electron/<version>`. Some sign-in providers — notably "Sign in with Google" — refuse sign-in in
browsers they consider embedded. Direct logins of the websites the owner uses (social networks, a forum,
Instagram, LinkedIn) are not known to be affected.

Many Electron-based browsers remove the Electron and app tokens to look like Chrome. That is a
form of identity masking: it can violate provider policies, it breaks again when providers detect
Electron by other signals, and REQUIREMENTS 17a forbids browser identity spoofing and
detection-evasion features.

## Decision

Keep Electron's default user agent. ZE Browser does not change the user agent, client hints or
other identification, per site or globally.

## Alternatives considered

| Option | Why not (for now) |
|---|---|
| Standard Chrome user agent everywhere | Masks the browser identity; forbidden by REQUIREMENTS 17a. |
| Chrome user agent only for selected sign-in domains, as an opt-in setting | Still masking; the owner's websites (social networks, a forum, Instagram, LinkedIn) sign in directly without it. |
| Open Google sign-in in the default browser | The login would not end up in the account's session, so it would not help. |

## Consequences

**Positive**

- Honest identification; no arms race with providers' detection.

**Negative**

- "Sign in with Google" (and possibly other providers) may show a message that the browser is not
  secure. Users can sign in with the website's own login, or use Chrome/Edge for that website.

## Revisit when

- A website the owner needs refuses the default user agent (open a new issue with the website and
  the message shown).

[#64]: https://github.com/sidexhustle/ZEBrowser/issues/64
