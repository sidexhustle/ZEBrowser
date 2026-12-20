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
--> statement-breakpoint
CREATE INDEX `bookmarks_parent_position` ON `bookmarks` (`parent_id`,`position`);