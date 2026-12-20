## ADDED Requirements

### Requirement: Still picture of the page under menus and dialogs
While a menu, list or dialog covers part of the page area, the system SHALL show a still picture
of the active page in its place instead of an empty area, and SHALL show the live page again when
the overlay closes. The picture SHALL be delivered only to the application's own interface. Overlays
that cover the whole page area, such as the settings page, SHALL NOT capture the page.

#### Scenario: Menu over a page
- **WHEN** the user opens a menu while a web page is shown
- **THEN** a picture of the page stays visible behind the menu and the live page is hidden

#### Scenario: Menu closes
- **WHEN** the menu closes
- **THEN** the live page is shown again and the picture is removed

#### Scenario: Settings page
- **WHEN** the user opens the settings page
- **THEN** no picture of the page is taken
