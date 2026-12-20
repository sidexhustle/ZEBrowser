# bookmarks Specification

## Purpose

Lets the user keep bookmarks and nested folders for account groups, open them from a bar below the toolbar, organise them in Settings, and move them to and from Chrome and Edge.

## Requirements

### Requirement: Bookmarks of an account group
The system SHALL keep the bookmarks and nested folders across restarts and SHALL let each item directly on the bookmarks bar belong to no group or to exactly one account group; items inside a folder SHALL follow their folder. A bookmarks bar SHALL show only the items of the group of the account it belongs to; items without a group SHALL appear only in Settings › Bookmarks. When a group is deleted, its bookmarks SHALL lose their group.

#### Scenario: Another account
- **WHEN** the user switches to an account of another group
- **THEN** the bookmarks bar shows that group's bookmarks and not the previous group's

#### Scenario: Restart
- **WHEN** the app restarts
- **THEN** all bookmarks and folders are there in the same order and with the same groups

#### Scenario: No group
- **WHEN** a bookmark has no group
- **THEN** no bookmarks bar shows it and Settings › Bookmarks lists it as "No group"

#### Scenario: Group deleted
- **WHEN** the user deletes a group that has bookmarks
- **THEN** the bookmarks are kept without a group

### Requirement: Bookmarks bar
The system SHALL show the bookmarks on a bar below the toolbar of the main window, each with its website icon or a generic icon and its name. Folders SHALL open a menu and subfolders a submenu at any depth; bookmarks that do not fit on the bar SHALL be listed in a menu at its end.

#### Scenario: Nested folders
- **WHEN** the user opens a folder on the bar and points at a subfolder in it
- **THEN** the subfolder's bookmarks are shown in a submenu

#### Scenario: Not enough room
- **WHEN** the bookmarks do not fit on the bar
- **THEN** the ones that do not fit are listed in the "»" menu at the end of the bar

#### Scenario: No bookmarks yet
- **WHEN** there are no bookmarks
- **THEN** the bar explains how to add bookmarks and offers to import them

### Requirement: Open a bookmark
The system SHALL open a clicked bookmark in the current tab of the current account and SHALL open it in a new background tab of that account on Ctrl+click or middle-click. When the current tab is shown in its own window, or the account has no tab, a click SHALL open a new tab. Without any account, bookmarks SHALL not open.

#### Scenario: Click
- **WHEN** the user clicks a bookmark while account A is current
- **THEN** its address opens in the current tab of account A

#### Scenario: Ctrl+click
- **WHEN** the user Ctrl+clicks or middle-clicks a bookmark
- **THEN** it opens in a new background tab of the current account and the current tab stays shown

### Requirement: Bookmark the current page
The system SHALL bookmark the page of the current tab — its address, title and website icon — at the end of the bookmarks bar, in the group of the tab's account, when the user chooses the star in the address field or presses Ctrl+D, and SHALL then offer to rename it, choose its folder or remove it. A page whose address is already bookmarked in that group SHALL show a filled star and SHALL be edited instead of added again.

#### Scenario: Star
- **WHEN** the user chooses the star on a page that is not bookmarked
- **THEN** the page appears at the end of the bookmarks bar of the account's group and a panel shows its name and folder

#### Scenario: Already bookmarked
- **WHEN** the user presses Ctrl+D on a page that is already bookmarked in the account's group
- **THEN** no second bookmark is added and the panel edits the existing one

#### Scenario: Remove
- **WHEN** the user chooses Remove in the panel
- **THEN** the bookmark is deleted and the star is no longer filled

### Requirement: Organise bookmarks
The system SHALL let the user add, rename, move, regroup and delete bookmarks and folders from the bar's menu and Settings › Bookmarks; in Settings also several selected items at once, by drag and drop or "Delete selected". Deleting a folder with contents SHALL ask first; a folder SHALL not move into itself.

#### Scenario: Move into a folder
- **WHEN** the user edits a bookmark on the bar and chooses folder "News"
- **THEN** the bookmark leaves the bar and is the last item of "News"

#### Scenario: Delete a folder with contents
- **WHEN** the user deletes a folder that contains bookmarks and confirms
- **THEN** the folder and everything in it are deleted

#### Scenario: Not a web address
- **WHEN** the user saves a bookmark with an address that is not a web address
- **THEN** the bookmark is not saved and the reason is shown

#### Scenario: Drag several
- **WHEN** the user selects three bookmarks with Ctrl+click and drags them onto folder "Friends"
- **THEN** the three bookmarks are the last items of "Friends" in their previous order

#### Scenario: Delete several
- **WHEN** the user selects several bookmarks, chooses "Delete selected" and confirms
- **THEN** all of them are deleted

### Requirement: Show or hide the bookmarks bar
The system SHALL show the bookmarks bar by default and SHALL let the user hide or show it with Ctrl+Shift+B, the bar's right-click menu or Settings › Bookmarks, remembering the choice.

#### Scenario: Hide
- **WHEN** the user presses Ctrl+Shift+B while the bar is shown
- **THEN** the bar is hidden in every window, also after a restart, until the user shows it again

### Requirement: Bookmark shortcuts
The system SHALL bookmark the current page with Ctrl+D, toggle the bar with Ctrl+Shift+B and open Settings › Bookmarks with Ctrl+Shift+O in the main window, also while a web page there has keyboard focus. In a tab window these keys SHALL go to its web page.

#### Scenario: Ctrl+D in a page
- **WHEN** a web page in the main window has focus and the user presses Ctrl+D
- **THEN** the page is bookmarked and the bookmark panel opens

#### Scenario: Tab window
- **WHEN** a web page in a tab window has focus and the user presses Ctrl+D
- **THEN** the key goes to the web page and nothing is bookmarked

### Requirement: Export bookmarks for Chrome and Edge
The system SHALL export all bookmarks and folders to a bookmarks HTML file in the format of Chrome's bookmark export — the bookmarks-bar folder, nested folders, names, addresses, dates and icons — so that Chrome and Edge import it.

#### Scenario: Export
- **WHEN** the user chooses Export… in Settings › Bookmarks
- **THEN** a bookmarks HTML file with all bookmarks in the bookmarks-bar folder is saved where the user chose

#### Scenario: Round trip
- **WHEN** the exported file is imported into an empty ZE Browser
- **THEN** the same bookmarks and folders appear on the bar in the same order

### Requirement: Import bookmarks from Chrome and Edge
The system SHALL import bookmarks HTML files of Chrome, Edge and other browsers, keeping folders, order, names and addresses, into a new folder "Imported" ("Imported (1)" and so on) without a group: first the file's bookmarks-bar items, then its other items. Duplicates SHALL be kept.

#### Scenario: Empty bar
- **WHEN** the user imports a Chrome export while there are no bookmarks
- **THEN** the file's bookmarks are in a new folder "Imported" without a group, the bookmarks-bar items first

#### Scenario: Bar with bookmarks
- **WHEN** the user imports a file while a folder "Imported" exists
- **THEN** everything from the file is in a new folder "Imported (1)" without a group

#### Scenario: Entries that are not web addresses
- **WHEN** the file contains `javascript:` or `file:` bookmarks
- **THEN** they are skipped, the others are imported and the number skipped is shown

### Requirement: Bookmark files are checked before anything changes
The system SHALL refuse a file that is not a bookmarks HTML file, larger than 50 MB, nested deeper than 32 levels or that would bring the number of bookmarks and folders above 10,000, SHALL explain why and SHALL change nothing. Names longer than 300 characters SHALL be shortened; icons that are not small PNG images SHALL be left out.

#### Scenario: Foreign file
- **WHEN** the user chooses a file that is not a bookmarks HTML file
- **THEN** an explanation is shown and the bookmarks do not change

#### Scenario: Too many bookmarks
- **WHEN** an import would make more than 10,000 bookmarks and folders
- **THEN** it is refused with an explanation and nothing is imported

### Requirement: Bookmark icon from a link or a file
The system SHALL let the user give a bookmark an icon from an image link (downloaded only when the user asks) or from an image file, made into a small icon, and SHALL let the user go back to the automatic icon. An image that is not saved SHALL be discarded.

#### Scenario: Icon from a link
- **WHEN** the user pastes an image link in the bookmark dialog, chooses Use and saves
- **THEN** the bookmark shows that image as its icon on the bar and in exports

#### Scenario: Cancelled
- **WHEN** the user downloads an image in the bookmark dialog and cancels
- **THEN** the bookmark keeps its previous icon and nothing is stored

### Requirement: Website icon for bookmarks without one
The system SHALL give bookmarks without an icon the website icon of their page when a page with exactly that address has loaded in any account.

#### Scenario: Page opened
- **WHEN** the user opens a bookmark that has no icon and the page shows a website icon
- **THEN** the bookmark shows that icon from then on, also after a restart

### Requirement: Open all bookmarks of a folder
The system SHALL offer "Open all" when the user right-clicks a folder on the bookmarks bar of the main window and SHALL then open every bookmark directly in that folder (not in its subfolders) as a new tab of the account being used, showing the first one, without asking first.

#### Scenario: Open all
- **WHEN** the user chooses "Open all" on a folder with three bookmarks and a subfolder while account B is current
- **THEN** three new tabs of account B open with those bookmarks and the first one is shown
