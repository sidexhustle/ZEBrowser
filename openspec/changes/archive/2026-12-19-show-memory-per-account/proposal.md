# Proposal

## Why

Issue #46 (idea, accepted for v1.0 under the owner's completion instruction of 2026-12-19): with
10–40 accounts the owner needs to see which awake accounts use the most memory to decide which to
put to sleep.

## What Changes

- Settings › Performance shows **Memory use** (desktop app): each awake account with the memory of
  the processes that render its pages, popups and frames, the app's shared processes (interface,
  graphics, network, helpers) and the total. The list refreshes every 5 seconds while open and on
  request; each background account has a **Sleep** button.
- Memory is measured only when the section is open (`performance:memory` command); nothing is
  recorded or sent anywhere. Windows private bytes are used where available.
- A pure aggregation module `src/modules/performance/memory-usage.ts` attributes processes to
  accounts (sessions never share page processes).

## Capabilities

### Modified Capabilities
- `account-sessions`: memory use per awake account.
