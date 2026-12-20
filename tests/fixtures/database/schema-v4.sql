-- Synthetic database in the schema of migrations 0000_initial … 0003_bookmark_groups (released in 1.8.0).
-- Used by tests/integration to prove newer versions still open data written by older ones.
-- Never edit: add a new fixture for each released schema version instead.
CREATE TABLE `accounts` (
	`id` text PRIMARY KEY NOT NULL,
	`group_id` text NOT NULL,
	`position` integer NOT NULL,
	`name` text NOT NULL,
	`home_url` text NOT NULL,
	`site_id` text NOT NULL,
	`color` text NOT NULL,
	`avatar` text NOT NULL,
	`icon` text,
	`never_sleep` integer DEFAULT false NOT NULL,
	`notifications` text DEFAULT 'all' NOT NULL,
	FOREIGN KEY (`group_id`) REFERENCES `groups`(`id`) ON UPDATE no action ON DELETE restrict
);

CREATE TABLE `groups` (
	`id` text PRIMARY KEY NOT NULL,
	`position` integer NOT NULL,
	`name` text NOT NULL,
	`collapsed` integer DEFAULT false NOT NULL
);

CREATE TABLE `meta` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL
);

CREATE TABLE `pending_profile_deletions` (
	`account_id` text PRIMARY KEY NOT NULL,
	`requested_at` integer NOT NULL
);

CREATE TABLE `settings` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL
);

CREATE TABLE `site_permissions` (
	`account_id` text NOT NULL,
	`origin` text NOT NULL,
	`permission` text NOT NULL,
	`allow` integer NOT NULL,
	`decided_at` integer NOT NULL,
	PRIMARY KEY(`account_id`, `origin`, `permission`),
	FOREIGN KEY (`account_id`) REFERENCES `accounts`(`id`) ON UPDATE no action ON DELETE cascade
);

CREATE TABLE `tabs` (
	`id` text PRIMARY KEY NOT NULL,
	`account_id` text NOT NULL,
	`position` integer NOT NULL,
	`url` text NOT NULL,
	`title` text NOT NULL,
	`active` integer DEFAULT false NOT NULL,
	FOREIGN KEY (`account_id`) REFERENCES `accounts`(`id`) ON UPDATE no action ON DELETE cascade
);
INSERT INTO groups (id, position, name, collapsed) VALUES ('grp-social', 0, 'Social', 0), ('grp-forum', 1, 'Forum', 1);
INSERT INTO accounts (id, group_id, position, name, home_url, site_id, color, avatar, icon, never_sleep, notifications) VALUES
  ('acc-social-personal', 'grp-social', 0, 'Personal', 'https://linkedin.com/', 'linkedin', 'blue', '{"kind":"initials","text":"P"}', NULL, 0, 'all'),
  ('acc-social-business', 'grp-social', 1, 'Business', 'https://linkedin.com/', 'linkedin', 'indigo', '{"kind":"initials"}', 'briefcase', 1, 'badge-only'),
  ('acc-forum-main', 'grp-forum', 2, 'Main', 'https://forum.example/', 'oldsite', 'teal', '{"kind":"initials"}', NULL, 0, 'off');
INSERT INTO tabs (id, account_id, position, url, title, active) VALUES
  ('tab-1', 'acc-social-personal', 0, 'https://linkedin.com/', 'LinkedIn', 0),
  ('tab-2', 'acc-social-personal', 1, 'https://linkedin.com/messages/', 'Messages', 1),
  ('tab-3', 'acc-forum-main', 0, 'https://forum.example/', 'Forum', 1);
INSERT INTO settings (key, value) VALUES ('adblock', 'false'), ('sleepAfterMinutes', '30'), ('theme', '"light"'), ('sidebarWidth', '280');
INSERT INTO site_permissions (account_id, origin, permission, allow, decided_at) VALUES ('acc-social-personal', 'https://linkedin.com', 'notifications', 1, 1797600000000);
INSERT INTO meta (key, value) VALUES ('initialized', '1'), ('lastAccountId', 'acc-forum-main');
CREATE TABLE `saved_logins` (
	`id` text PRIMARY KEY NOT NULL,
	`account_id` text NOT NULL,
	`origin` text NOT NULL,
	`username` text NOT NULL,
	`secret` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`account_id`) REFERENCES `accounts`(`id`) ON UPDATE no action ON DELETE cascade
);
CREATE UNIQUE INDEX `saved_logins_account_origin_username` ON `saved_logins` (`account_id`,`origin`,`username`);
INSERT INTO saved_logins (id, account_id, origin, username, secret, created_at, updated_at) VALUES
  ('login-fixture-1', 'acc-social-personal', 'https://www.linkedin.com', 'synthetic.user@example.com', 'AQAAANCMnd8BFdERjHoAwE/Cl+sBAAAA', 1797600000000, 1797600000000);
CREATE TABLE `bookmarks` (
	`id` text PRIMARY KEY NOT NULL,
	`parent_id` text,
	`position` integer NOT NULL,
	`kind` text NOT NULL,
	`title` text NOT NULL,
	`url` text,
	`icon` text,
	`added_at` integer NOT NULL,
	FOREIGN KEY (`parent_id`) REFERENCES `bookmarks`(`id`) ON UPDATE no action ON DELETE cascade
);
CREATE INDEX `bookmarks_parent_position` ON `bookmarks` (`parent_id`,`position`);
INSERT INTO bookmarks (id, parent_id, position, kind, title, url, icon, added_at) VALUES
  ('bm-fixture-docs', NULL, 0, 'link', 'Documentation', 'https://docs.example/', 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAGUlEQVR42mOQq7jznxLMMGrAqAGjBgwXAwBS3HEfXnXoBQAAAABJRU5ErkJggg==', 1797600000000),
  ('bm-fixture-news', NULL, 1, 'folder', 'News', NULL, NULL, 1797600000000),
  ('bm-fixture-daily', 'bm-fixture-news', 0, 'folder', 'Daily', NULL, NULL, 1797600000000),
  ('bm-fixture-paper', 'bm-fixture-daily', 0, 'link', 'Morning paper', 'https://news.example/today?edition=1&lang=en', NULL, 1797600000000),
  ('bm-fixture-forum', 'bm-fixture-news', 1, 'link', 'Forum', 'https://forum.example/', NULL, 1797600000000),
  ('bm-fixture-empty', NULL, 2, 'folder', 'Empty folder', NULL, NULL, 1797600000000);
ALTER TABLE `bookmarks` ADD `group_id` text REFERENCES groups(id) ON DELETE set null;
UPDATE bookmarks SET group_id = 'grp-social' WHERE id = 'bm-fixture-docs';
UPDATE bookmarks SET group_id = 'grp-forum' WHERE id = 'bm-fixture-news';
PRAGMA user_version = 4;
