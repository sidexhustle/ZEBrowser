## ADDED Requirements

### Requirement: Find accounts that are not signed in
The system SHALL, only when the user asks in Settings › Manage accounts, look at the website of every account and list the accounts whose website asks to sign in. It SHALL list accounts that could not be checked separately with the reason, and SHALL only count the others as not having asked to sign in. The check SHALL use the open page of an awake account when that page is on the account's website, SHALL NOT wake sleeping accounts, SHALL be stoppable, and SHALL keep its results in memory only.

#### Scenario: Signed-out accounts
- **WHEN** the user chooses Show accounts not signed in while some accounts are signed out (a sign-in link, a redirect to a sign-in page or a sign-in form that appears late)
- **THEN** exactly those accounts are listed as not signed in and sleeping accounts stay asleep

#### Scenario: Sign in again
- **WHEN** the user chooses Open for a listed account, signs in and chooses Check again for it
- **THEN** its website was shown and the account leaves the list while the other results stay

#### Scenario: Website cannot be checked
- **WHEN** an account's website answers with an error without asking to sign in
- **THEN** the account is listed as "Could not be checked" with the reason, not as signed in or signed out

#### Scenario: Awake account
- **WHEN** an awake account has a page of its website open
- **THEN** that page is read and the website is not loaded a second time

#### Scenario: Account deleted during the check
- **WHEN** the user deletes an account while it waits to be checked or is being checked
- **THEN** its hidden page closes, it is not opened afterwards and its data folder does not come back
