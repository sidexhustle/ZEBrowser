# app-security Specification

## Purpose

Protects the computer, the app and every account from untrusted website content.

## Requirements

### Requirement: Sandboxed web pages
The system SHALL run every web page and popup sandboxed, with context isolation and without Node.js or access to the app's bridge.

#### Scenario: No Node.js in pages
- **WHEN** a page checks for require, process or the app bridge
- **THEN** none of them exist

### Requirement: Protected app interface
The system SHALL serve its own interface from a private origin with a strict content security policy, SHALL not let it navigate away or open windows, and SHALL accept commands only from that interface with validated input. The interface of a tab window SHALL be limited to a fixed set of commands acting on its own tab.

#### Scenario: Injected script
- **WHEN** an inline or remote script is injected into the app interface
- **THEN** it does not run

#### Scenario: Malformed command
- **WHEN** a command with an invalid account identifier is sent
- **THEN** it is rejected

#### Scenario: Tab window commands
- **WHEN** the interface of a tab window sends a command outside its fixed set, or one naming another tab
- **THEN** it is rejected and nothing changes

### Requirement: No local files from websites
The system SHALL prevent web pages and the address bar from opening local files.

#### Scenario: file:// navigation
- **WHEN** a page tries to navigate to a file:// address
- **THEN** the navigation is blocked and the page stays where it was

### Requirement: No network traffic of the app's own
The system SHALL NOT contact any server by itself except to download ad-block filter lists and their redirect resources, the update check the user starts, an image the user asks to download from a link, and the accounts' own websites when the user starts the check for accounts that are not signed in; all other traffic SHALL come from websites the user opens.

#### Scenario: Recorded session
- **WHEN** a whole session is recorded with Chromium's network log in test mode (local filter lists), including typing misspelled words and opening Settings
- **THEN** no server other than the local test site was contacted

### Requirement: Restricted website notification bridge
The system SHALL accept only bounded notification messages from registered account main frames.
Account and origin SHALL be derived from trusted Electron sender
information, never supplied by website payloads. Remote content SHALL retain sandboxing and
context isolation and SHALL NOT gain access to application commands, files or arbitrary IPC.

#### Scenario: Spoofed account
- **WHEN** a website sends a notification message claiming another account or an arbitrary path
- **THEN** the message is refused and cannot affect that account or the filesystem

### Requirement: Trusted update source and safe replacement
The system SHALL accept update metadata and files only from the configured official repository,
validate version/platform/architecture and integrity, and reject unsafe archives before extraction
or program replacement. Websites SHALL NOT supply update paths, executables, arguments or sources.

#### Scenario: Untrusted archive
- **WHEN** an update archive contains traversal, links, unexpected roots or personal data
- **THEN** the update is refused without changing the installed application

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

### Requirement: Safe image downloads
An image download the user starts SHALL carry no cookies or login of any account, SHALL only reach web addresses on the internet (not this computer or the local network, checked again on every redirect), SHALL stop after 15 seconds or 5 MB, and SHALL accept only PNG, JPEG, GIF, WebP or ICO images of at most 4096×4096 pixels, recognised by their content.

#### Scenario: Local address
- **WHEN** the user pastes a link to a local network address, or a link that redirects there
- **THEN** nothing is downloaded from that address and the reason is shown

#### Scenario: Not an image
- **WHEN** the link returns a web page or an SVG file
- **THEN** it is refused and nothing is kept

### Requirement: Hidden pages of the sign-in check
The system SHALL load websites for the sign-in check with the same isolation as other web pages and SHALL refuse them, without asking the user, every permission, notification, download, popup, dialog, passkey request and link to another application. The check SHALL only read the page: it SHALL NOT type, click or send anything.

#### Scenario: Website asks for everything
- **WHEN** a website checked in the background shows an alert, asks for notifications and location, opens a popup and an app link, and looks for passkeys
- **THEN** the user is asked nothing, no window appears and passkeys are unavailable to that page
