## ADDED Requirements

### Requirement: Popups cannot disguise themselves
Popup windows opened by websites SHALL always have a normal window frame, be closable and stay on
the visible screen, and SHALL NOT be full screen, kiosk, modal, transparent or always on top,
whatever the website requests. The popup's title SHALL start with the website's host.

#### Scenario: Hostile window features
- **WHEN** a page opens a popup asking for no frame, kiosk mode, always on top, no close button and a huge size
- **THEN** the popup is framed, closable, not kiosk or always on top, fits the screen and its title starts with the host

### Requirement: No client certificates and no debugging interface
The system SHALL never send a Windows client certificate to a website automatically, and the
packaged application SHALL NOT start with a remote debugging interface outside automated tests.

#### Scenario: Certificate request
- **WHEN** a website asks for a client certificate
- **THEN** the connection continues without one

#### Scenario: Remote debugging switch
- **WHEN** the packaged application is started with a remote debugging switch outside automated tests
- **THEN** it refuses to start and exposes no debugging endpoint

### Requirement: Downloaded files are marked as coming from the internet
Completed downloads SHALL carry the Windows Mark of the Web so that Windows and other applications
treat them as downloaded from the internet.

#### Scenario: Download
- **WHEN** a file is downloaded
- **THEN** it has a Zone.Identifier with the internet zone
