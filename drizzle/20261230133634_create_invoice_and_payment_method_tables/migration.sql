CREATE TABLE `guild_payment_methods` (
	`guild_id` text NOT NULL,
	`name` text NOT NULL,
	CONSTRAINT `guild_payment_methods_pk` PRIMARY KEY(`guild_id`, `name`)
);
--> statement-breakpoint
CREATE TABLE `invoice_payment_methods` (
	`invoice_id` blob NOT NULL,
	`name` text NOT NULL,
	CONSTRAINT `invoice_payment_methods_pk` PRIMARY KEY(`invoice_id`, `name`)
);
--> statement-breakpoint
CREATE TABLE `invoice_targets` (
	`invoice_id` blob NOT NULL,
	`user_id` text NOT NULL,
	`display_name` text NOT NULL,
	`state` text NOT NULL,
	`paid_method_name` text,
	CONSTRAINT `invoice_targets_pk` PRIMARY KEY(`invoice_id`, `user_id`),
	CONSTRAINT `fk_invoice_targets_invoice_id_paid_method_name_invoice_payment_methods_invoice_id_name_fk` FOREIGN KEY (`invoice_id`,`paid_method_name`) REFERENCES `invoice_payment_methods`(`invoice_id`,`name`)
);
--> statement-breakpoint
CREATE TABLE `invoices` (
	`id` blob PRIMARY KEY NOT NULL,
	`status` text NOT NULL,
	`guild_id` text NOT NULL,
	`channel_id` text NOT NULL,
	`message_id` text,
	`creator_id` text NOT NULL,
	`title` text NOT NULL,
	`description` text,
	`amount` integer NOT NULL,
	`due_date` text NOT NULL,
	`group_name` text
);
--> statement-breakpoint
CREATE TABLE `payment_methods` (
	`guild_id` text NOT NULL,
	`user_id` text NOT NULL,
	`name` text NOT NULL,
	CONSTRAINT `payment_methods_pk` PRIMARY KEY(`guild_id`, `user_id`, `name`),
	CONSTRAINT `fk_payment_methods_guild_id_name_guild_payment_methods_guild_id_name_fk` FOREIGN KEY (`guild_id`,`name`) REFERENCES `guild_payment_methods`(`guild_id`,`name`) ON UPDATE CASCADE ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX `invoice_targets_user_id_state_idx` ON `invoice_targets` (`user_id`,`state`);--> statement-breakpoint
CREATE INDEX `invoices_creator_id_guild_id_status_idx` ON `invoices` (`creator_id`,`guild_id`,`status`);--> statement-breakpoint
CREATE INDEX `invoices_due_date_status_idx` ON `invoices` (`due_date`,`status`);--> statement-breakpoint
CREATE INDEX `invoices_guild_id_status_idx` ON `invoices` (`guild_id`,`status`);