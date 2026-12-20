# ad-blocking Specification

## Purpose

Blocks ads and trackers for all accounts and websites with one global switch.

## Requirements

### Requirement: One global adblock switch
The system SHALL block requests matching the ad and tracker filter lists in every account when adblock is on, SHALL never block the page itself, and SHALL offer one switch for all accounts and websites (no per-account or per-site rules).

#### Scenario: Switch off
- **WHEN** the user switches adblock off in the toolbar
- **THEN** previously blocked requests load in every account

### Requirement: Filter list updates without breaking browsing
The system SHALL download filter lists when none are cached and refresh them weekly; when a download fails it SHALL keep using cached lists, or browse without blocking when none exist, and SHALL show the status.

#### Scenario: Offline first start
- **WHEN** the filter lists cannot be downloaded and none are cached
- **THEN** websites load normally and adblock shows that lists are not available yet
