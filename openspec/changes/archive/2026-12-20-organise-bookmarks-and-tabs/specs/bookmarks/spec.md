## RENAMED Requirements

- FROM: `### Requirement: Bookmarks shared by all accounts`
- TO: `### Requirement: Bookmarks of an account group`

## MODIFIED Requirements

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

## ADDED Requirements

### Requirement: Open all bookmarks of a folder
The system SHALL offer "Open all" when the user right-clicks a folder on the bookmarks bar of the main window and SHALL then open every bookmark directly in that folder (not in its subfolders) as a new tab of the account being used, showing the first one, without asking first.

#### Scenario: Open all
- **WHEN** the user chooses "Open all" on a folder with three bookmarks and a subfolder while account B is current
- **THEN** three new tabs of account B open with those bookmarks and the first one is shown
