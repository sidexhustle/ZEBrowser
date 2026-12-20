## ADDED Requirements

### Requirement: Clear one account's website data
The system SHALL let the user clear the website data of a single account without deleting it,
either the cache only (logins are kept) or everything (cookies, website storage, service workers
and caches; the account is signed out of every website). Clearing SHALL NOT change any other
account, and SHALL keep the account's name, group, tabs, settings, remembered website permissions
and zoom levels. After signing out, the account's open pages SHALL reload and its popups SHALL close.

#### Scenario: Clear the cache
- **WHEN** the user clears the cache of a signed-in account
- **THEN** the account stays signed in after reloading its page

#### Scenario: Sign out and clear everything
- **WHEN** the user chooses "Sign out and clear everything" for one account
- **THEN** its open page reloads signed out, another account of the same website stays signed in,
  and both states remain after restarting the application

#### Scenario: Sleeping account
- **WHEN** the user clears the website data of a sleeping account
- **THEN** the data is cleared without loading the account's pages
