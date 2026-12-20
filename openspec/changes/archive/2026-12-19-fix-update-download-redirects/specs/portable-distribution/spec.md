## ADDED Requirements

### Requirement: Trusted update addresses
Update checks and downloads SHALL follow GitHub's redirects to its download servers and SHALL
contact only the fixed release API, downloads of the official repository's releases and GitHub's
download CDN, over HTTPS; every redirect hop SHALL be checked before it is contacted.

#### Scenario: Download through GitHub's CDN
- **WHEN** GitHub answers a release download with a redirect to its download CDN
- **THEN** the updater follows the redirect and downloads the release

#### Scenario: Untrusted redirect
- **WHEN** a release request redirects to any other address
- **THEN** that address is not contacted and the check reports an untrusted source

### Requirement: Update downloads tolerate slow connections
An update download SHALL continue for as long as data keeps arriving and SHALL stop only after
60 seconds without any data, explaining that the user can try again or update with Update.bat.

#### Scenario: Slow connection
- **WHEN** a download takes many minutes but data keeps arriving
- **THEN** it continues until the release is complete and verified

#### Scenario: Stalled download
- **WHEN** no data arrives for 60 seconds
- **THEN** the download stops, no program files are replaced, and the message suggests trying again or Update.bat
