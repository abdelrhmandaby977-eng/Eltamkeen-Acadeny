CREATE TABLE `assistantMessages` (
	`id` int AUTO_INCREMENT NOT NULL,
	`threadId` int NOT NULL,
	`author` enum('person','assistant','staff') NOT NULL,
	`body` text NOT NULL,
	`externalId` varchar(190),
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `assistantMessages_id` PRIMARY KEY(`id`),
	CONSTRAINT `assistantMessages_externalId_unique` UNIQUE(`externalId`)
);
--> statement-breakpoint
CREATE TABLE `assistantThreads` (
	`id` int AUTO_INCREMENT NOT NULL,
	`channel` enum('app','whatsapp') NOT NULL,
	`contact` varchar(32) NOT NULL,
	`state` text,
	`needsHuman` boolean NOT NULL DEFAULT false,
	`urgent` boolean NOT NULL DEFAULT false,
	`lastInboundAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `assistantThreads_id` PRIMARY KEY(`id`),
	CONSTRAINT `assistant_thread_unique` UNIQUE(`channel`,`contact`)
);
--> statement-breakpoint
CREATE TABLE `attendanceRecords` (
	`id` int AUTO_INCREMENT NOT NULL,
	`sessionId` int NOT NULL,
	`studentId` int NOT NULL,
	`status` enum('present','absent','late','excused') NOT NULL,
	`notes` varchar(500),
	`recordedById` int NOT NULL,
	`recordedAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `attendanceRecords_id` PRIMARY KEY(`id`),
	CONSTRAINT `attendance_session_student_unique` UNIQUE(`sessionId`,`studentId`)
);
--> statement-breakpoint
CREATE TABLE `circles` (
	`id` int AUTO_INCREMENT NOT NULL,
	`kind` enum('group','private') NOT NULL DEFAULT 'group',
	`name` varchar(160) NOT NULL,
	`mosqueName` varchar(160) NOT NULL,
	`description` text,
	`level` enum('beginner','intermediate','advanced') NOT NULL DEFAULT 'beginner',
	`teacherId` int NOT NULL,
	`capacity` int NOT NULL DEFAULT 20,
	`meetingSummary` varchar(255) NOT NULL,
	`status` enum('active','paused','completed') NOT NULL DEFAULT 'active',
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `circles_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `directMessages` (
	`id` int AUTO_INCREMENT NOT NULL,
	`senderId` int NOT NULL,
	`recipientId` int NOT NULL,
	`body` text NOT NULL,
	`isRead` boolean NOT NULL DEFAULT false,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`readAt` timestamp,
	CONSTRAINT `directMessages_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `enrollments` (
	`id` int AUTO_INCREMENT NOT NULL,
	`circleId` int NOT NULL,
	`studentId` int NOT NULL,
	`status` enum('active','paused','completed','withdrawn') NOT NULL DEFAULT 'active',
	`joinedAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `enrollments_id` PRIMARY KEY(`id`),
	CONSTRAINT `enrollments_circle_student_unique` UNIQUE(`circleId`,`studentId`)
);
--> statement-breakpoint
CREATE TABLE `guardianStudentLinks` (
	`id` int AUTO_INCREMENT NOT NULL,
	`guardianId` int NOT NULL,
	`studentId` int NOT NULL,
	`relationship` varchar(64) NOT NULL DEFAULT 'ولي الأمر',
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `guardianStudentLinks_id` PRIMARY KEY(`id`),
	CONSTRAINT `guardian_student_unique` UNIQUE(`guardianId`,`studentId`)
);
--> statement-breakpoint
CREATE TABLE `notifications` (
	`id` int AUTO_INCREMENT NOT NULL,
	`recipientId` int NOT NULL,
	`type` enum('attendance','progress','points','task','message','lesson','general') NOT NULL,
	`title` varchar(200) NOT NULL,
	`body` text NOT NULL,
	`href` varchar(255),
	`isRead` boolean NOT NULL DEFAULT false,
	`whatsappHandled` boolean NOT NULL DEFAULT false,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `notifications_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `pledges` (
	`id` int AUTO_INCREMENT NOT NULL,
	`kind` enum('student','teacher','general') NOT NULL,
	`donorType` enum('individual','organization') NOT NULL,
	`name` varchar(160) NOT NULL,
	`phone` varchar(32) NOT NULL,
	`onBehalfOf` varchar(160),
	`note` varchar(1000),
	`status` enum('new','contacted','active','closed') NOT NULL DEFAULT 'new',
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `pledges_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `pointsLedger` (
	`id` int AUTO_INCREMENT NOT NULL,
	`studentId` int NOT NULL,
	`sourceType` enum('attendance','memorization','revision','challenge','manual') NOT NULL,
	`points` int NOT NULL,
	`description` varchar(400) NOT NULL,
	`createdById` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `pointsLedger_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `progressRecords` (
	`id` int AUTO_INCREMENT NOT NULL,
	`circleId` int NOT NULL,
	`studentId` int NOT NULL,
	`teacherId` int NOT NULL,
	`recordedAt` timestamp NOT NULL DEFAULT (now()),
	`memorizationFrom` varchar(120),
	`memorizationTo` varchar(120),
	`revisionFrom` varchar(120),
	`revisionTo` varchar(120),
	`tajweedGrade` enum('excellent','very_good','good','needs_support'),
	`notes` text,
	`pointsAwarded` int NOT NULL DEFAULT 0,
	CONSTRAINT `progressRecords_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `sessions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`circleId` int NOT NULL,
	`teacherId` int NOT NULL,
	`title` varchar(180) NOT NULL,
	`startsAt` timestamp NOT NULL,
	`endsAt` timestamp,
	`status` enum('scheduled','in_progress','completed','cancelled','missed') NOT NULL DEFAULT 'scheduled',
	`notes` text,
	`studentId` int,
	`teacherSlot` varchar(40),
	`studentSlot` varchar(40),
	`cancelledById` int,
	`cancelReason` varchar(300),
	`teacherJoinedAt` timestamp,
	`studentJoinedAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `sessions_id` PRIMARY KEY(`id`),
	CONSTRAINT `sessions_teacherSlot_unique` UNIQUE(`teacherSlot`),
	CONSTRAINT `sessions_studentSlot_unique` UNIQUE(`studentSlot`)
);
--> statement-breakpoint
CREATE TABLE `tasks` (
	`id` int AUTO_INCREMENT NOT NULL,
	`circleId` int NOT NULL,
	`studentId` int,
	`title` varchar(200) NOT NULL,
	`description` text,
	`taskType` enum('memorization','revision','practice','challenge') NOT NULL,
	`dueAt` timestamp,
	`pointsAvailable` int NOT NULL DEFAULT 0,
	`status` enum('assigned','submitted','completed','overdue') NOT NULL DEFAULT 'assigned',
	`createdById` int NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `tasks_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `teacherAvailability` (
	`id` int AUTO_INCREMENT NOT NULL,
	`teacherId` int NOT NULL,
	`weekday` int NOT NULL,
	`startMinute` int NOT NULL,
	`endMinute` int NOT NULL,
	CONSTRAINT `teacherAvailability_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `teacherProfiles` (
	`teacherId` int NOT NULL,
	`credentials` text NOT NULL,
	`teachesChildren` boolean NOT NULL DEFAULT true,
	`maxStudents` int NOT NULL DEFAULT 10,
	`approvedAt` timestamp,
	`approvedById` int,
	CONSTRAINT `teacherProfiles_teacherId` PRIMARY KEY(`teacherId`)
);
--> statement-breakpoint
CREATE TABLE `users` (
	`id` int AUTO_INCREMENT NOT NULL,
	`login` varchar(190) NOT NULL,
	`passwordHash` varchar(255) NOT NULL,
	`sessionVersion` int NOT NULL DEFAULT 1,
	`name` varchar(160) NOT NULL,
	`email` varchar(190),
	`phone` varchar(32),
	`whatsapp` varchar(32),
	`gender` enum('male','female') NOT NULL,
	`birthDate` varchar(10),
	`accountStatus` enum('active','pending','suspended') NOT NULL DEFAULT 'active',
	`role` enum('admin','teacher','guardian','student') NOT NULL DEFAULT 'student',
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	`lastSignedIn` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `users_id` PRIMARY KEY(`id`),
	CONSTRAINT `users_login_unique` UNIQUE(`login`),
	CONSTRAINT `users_whatsapp_unique` UNIQUE(`whatsapp`)
);
--> statement-breakpoint
CREATE TABLE `whatsappLinkCodes` (
	`userId` int NOT NULL,
	`code` varchar(12) NOT NULL,
	`expiresAt` timestamp NOT NULL,
	CONSTRAINT `whatsappLinkCodes_userId` PRIMARY KEY(`userId`),
	CONSTRAINT `whatsappLinkCodes_code_unique` UNIQUE(`code`)
);
--> statement-breakpoint
CREATE INDEX `assistant_messages_thread_idx` ON `assistantMessages` (`threadId`,`id`);--> statement-breakpoint
CREATE INDEX `attendance_student_idx` ON `attendanceRecords` (`studentId`);--> statement-breakpoint
CREATE INDEX `circles_teacher_idx` ON `circles` (`teacherId`);--> statement-breakpoint
CREATE INDEX `messages_recipient_read_created_idx` ON `directMessages` (`recipientId`,`isRead`,`createdAt`);--> statement-breakpoint
CREATE INDEX `enrollments_student_idx` ON `enrollments` (`studentId`);--> statement-breakpoint
CREATE INDEX `guardian_links_student_idx` ON `guardianStudentLinks` (`studentId`);--> statement-breakpoint
CREATE INDEX `notifications_recipient_read_created_idx` ON `notifications` (`recipientId`,`isRead`,`createdAt`);--> statement-breakpoint
CREATE INDEX `points_student_created_idx` ON `pointsLedger` (`studentId`,`createdAt`);--> statement-breakpoint
CREATE INDEX `progress_student_recorded_idx` ON `progressRecords` (`studentId`,`recordedAt`);--> statement-breakpoint
CREATE INDEX `progress_circle_recorded_idx` ON `progressRecords` (`circleId`,`recordedAt`);--> statement-breakpoint
CREATE INDEX `sessions_circle_starts_idx` ON `sessions` (`circleId`,`startsAt`);--> statement-breakpoint
CREATE INDEX `sessions_status_ends_idx` ON `sessions` (`status`,`endsAt`);--> statement-breakpoint
CREATE INDEX `sessions_student_idx` ON `sessions` (`studentId`,`startsAt`);--> statement-breakpoint
CREATE INDEX `tasks_student_status_idx` ON `tasks` (`studentId`,`status`);--> statement-breakpoint
CREATE INDEX `availability_teacher_idx` ON `teacherAvailability` (`teacherId`);