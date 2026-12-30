import {
  boolean,
  index,
  int,
  mysqlEnum,
  mysqlTable,
  text,
  timestamp,
  uniqueIndex,
  varchar,
} from "drizzle-orm/mysql-core";

export const users = mysqlTable("users", {
  id: int("id").autoincrement().primaryKey(),
  /** اسم الدخول: إيميل للكبار، واسم مستخدم للأطفال اللي ولي أمرهم سجلهم. دايماً lowercase. */
  login: varchar("login", { length: 190 }).notNull().unique(),
  passwordHash: varchar("passwordHash", { length: 255 }).notNull(),
  /** بيزيد مع كل تغيير كلمة سر أو إيقاف، فكل الجلسات القديمة بتبطل. */
  sessionVersion: int("sessionVersion").default(1).notNull(),
  name: varchar("name", { length: 160 }).notNull(),
  email: varchar("email", { length: 190 }),
  phone: varchar("phone", { length: 32 }),
  /** رقم واتساب مؤكد: المستخدم بعت منه كود الربط بنفسه. */
  whatsapp: varchar("whatsapp", { length: 32 }).unique(),
  gender: mysqlEnum("gender", ["male", "female"]).notNull(),
  birthDate: varchar("birthDate", { length: 10 }),
  /** امتى الطالب القاصر شاف تنبيه متابعة ولي الأمر. */
  watchNoticeAt: timestamp("watchNoticeAt"),
  accountStatus: mysqlEnum("accountStatus", ["active", "pending", "suspended"]).default("active").notNull(),
  role: mysqlEnum("role", ["admin", "teacher", "guardian", "student"])
    .default("student")
    .notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull(),
});

export const circles = mysqlTable(
  "circles",
  {
    id: int("id").autoincrement().primaryKey(),
    /** private = مساحة طالب واحد مع معلمه، group = حلقة جماعية. */
    kind: mysqlEnum("kind", ["group", "private"]).default("group").notNull(),
    name: varchar("name", { length: 160 }).notNull(),
    mosqueName: varchar("mosqueName", { length: 160 }).notNull(),
    description: text("description"),
    level: mysqlEnum("level", ["beginner", "intermediate", "advanced"])
      .default("beginner")
      .notNull(),
    teacherId: int("teacherId").notNull(),
    capacity: int("capacity").default(20).notNull(),
    meetingSummary: varchar("meetingSummary", { length: 255 }).notNull(),
    status: mysqlEnum("status", ["active", "paused", "completed"])
      .default("active")
      .notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  table => [index("circles_teacher_idx").on(table.teacherId)],
);

export const enrollments = mysqlTable(
  "enrollments",
  {
    id: int("id").autoincrement().primaryKey(),
    circleId: int("circleId").notNull(),
    studentId: int("studentId").notNull(),
    status: mysqlEnum("status", ["active", "paused", "completed", "withdrawn"])
      .default("active")
      .notNull(),
    joinedAt: timestamp("joinedAt").defaultNow().notNull(),
  },
  table => [
    uniqueIndex("enrollments_circle_student_unique").on(table.circleId, table.studentId),
    index("enrollments_student_idx").on(table.studentId),
  ],
);

export const guardianStudentLinks = mysqlTable(
  "guardianStudentLinks",
  {
    id: int("id").autoincrement().primaryKey(),
    guardianId: int("guardianId").notNull(),
    studentId: int("studentId").notNull(),
    relationship: varchar("relationship", { length: 64 }).default("ولي الأمر").notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  table => [
    uniqueIndex("guardian_student_unique").on(table.guardianId, table.studentId),
    index("guardian_links_student_idx").on(table.studentId),
  ],
);

export const sessions = mysqlTable(
  "sessions",
  {
    id: int("id").autoincrement().primaryKey(),
    circleId: int("circleId").notNull(),
    teacherId: int("teacherId").notNull(),
    title: varchar("title", { length: 180 }).notNull(),
    startsAt: timestamp("startsAt").notNull(),
    endsAt: timestamp("endsAt"),
    status: mysqlEnum("status", ["scheduled", "in_progress", "completed", "cancelled", "missed"])
      .default("scheduled")
      .notNull(),
    notes: text("notes"),
    /** للحصص الفردية فقط. */
    studentId: int("studentId"),
    /** مفاتيح فريدة تمنع حجز نفس الميعاد مرتين حتى لو طلبين وصلوا في نفس اللحظة. */
    teacherSlot: varchar("teacherSlot", { length: 40 }).unique(),
    studentSlot: varchar("studentSlot", { length: 40 }).unique(),
    cancelledById: int("cancelledById"),
    cancelReason: varchar("cancelReason", { length: 300 }),
    teacherJoinedAt: timestamp("teacherJoinedAt"),
    studentJoinedAt: timestamp("studentJoinedAt"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  table => [
    index("sessions_circle_starts_idx").on(table.circleId, table.startsAt),
    index("sessions_status_ends_idx").on(table.status, table.endsAt),
    index("sessions_student_idx").on(table.studentId, table.startsAt),
  ],
);

export const attendanceRecords = mysqlTable(
  "attendanceRecords",
  {
    id: int("id").autoincrement().primaryKey(),
    sessionId: int("sessionId").notNull(),
    studentId: int("studentId").notNull(),
    status: mysqlEnum("status", ["present", "absent", "late", "excused"])
      .notNull(),
    notes: varchar("notes", { length: 500 }),
    recordedById: int("recordedById").notNull(),
    recordedAt: timestamp("recordedAt").defaultNow().notNull(),
  },
  table => [
    uniqueIndex("attendance_session_student_unique").on(table.sessionId, table.studentId),
    index("attendance_student_idx").on(table.studentId),
  ],
);

export const progressRecords = mysqlTable(
  "progressRecords",
  {
    id: int("id").autoincrement().primaryKey(),
    circleId: int("circleId").notNull(),
    studentId: int("studentId").notNull(),
    teacherId: int("teacherId").notNull(),
    recordedAt: timestamp("recordedAt").defaultNow().notNull(),
    memorizationFrom: varchar("memorizationFrom", { length: 120 }),
    memorizationTo: varchar("memorizationTo", { length: 120 }),
    revisionFrom: varchar("revisionFrom", { length: 120 }),
    revisionTo: varchar("revisionTo", { length: 120 }),
    tajweedGrade: mysqlEnum("tajweedGrade", ["excellent", "very_good", "good", "needs_support"]),
    notes: text("notes"),
    pointsAwarded: int("pointsAwarded").default(0).notNull(),
  },
  table => [
    index("progress_student_recorded_idx").on(table.studentId, table.recordedAt),
    index("progress_circle_recorded_idx").on(table.circleId, table.recordedAt),
  ],
);

export const pointsLedger = mysqlTable(
  "pointsLedger",
  {
    id: int("id").autoincrement().primaryKey(),
    studentId: int("studentId").notNull(),
    sourceType: mysqlEnum("sourceType", ["attendance", "memorization", "revision", "challenge", "manual"])
      .notNull(),
    points: int("points").notNull(),
    description: varchar("description", { length: 400 }).notNull(),
    createdById: int("createdById"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  table => [index("points_student_created_idx").on(table.studentId, table.createdAt)],
);

export const tasks = mysqlTable(
  "tasks",
  {
    id: int("id").autoincrement().primaryKey(),
    circleId: int("circleId").notNull(),
    studentId: int("studentId"),
    title: varchar("title", { length: 200 }).notNull(),
    description: text("description"),
    taskType: mysqlEnum("taskType", ["memorization", "revision", "practice", "challenge"])
      .notNull(),
    dueAt: timestamp("dueAt"),
    pointsAvailable: int("pointsAvailable").default(0).notNull(),
    status: mysqlEnum("status", ["assigned", "submitted", "completed", "overdue"])
      .default("assigned")
      .notNull(),
    createdById: int("createdById").notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  table => [index("tasks_student_status_idx").on(table.studentId, table.status)],
);

export const notifications = mysqlTable(
  "notifications",
  {
    id: int("id").autoincrement().primaryKey(),
    recipientId: int("recipientId").notNull(),
    type: mysqlEnum("type", ["attendance", "progress", "points", "task", "message", "lesson", "general"])
      .notNull(),
    title: varchar("title", { length: 200 }).notNull(),
    body: text("body").notNull(),
    href: varchar("href", { length: 255 }),
    isRead: boolean("isRead").default(false).notNull(),
    whatsappHandled: boolean("whatsappHandled").default(false).notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  table => [index("notifications_recipient_read_created_idx").on(table.recipientId, table.isRead, table.createdAt)],
);

export const directMessages = mysqlTable(
  "directMessages",
  {
    id: int("id").autoincrement().primaryKey(),
    senderId: int("senderId").notNull(),
    recipientId: int("recipientId").notNull(),
    body: text("body").notNull(),
    isRead: boolean("isRead").default(false).notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    readAt: timestamp("readAt"),
  },
  table => [index("messages_recipient_read_created_idx").on(table.recipientId, table.isRead, table.createdAt)],
);

export const teacherProfiles = mysqlTable("teacherProfiles", {
  teacherId: int("teacherId").primaryKey(),
  credentials: text("credentials").notNull(),
  teachesChildren: boolean("teachesChildren").default(true).notNull(),
  maxStudents: int("maxStudents").default(10).notNull(),
  approvedAt: timestamp("approvedAt"),
  approvedById: int("approvedById"),
});

/** أوقات المعلم الأسبوعية بتوقيت القاهرة، على شبكة نصف ساعة. */
export const teacherAvailability = mysqlTable(
  "teacherAvailability",
  {
    id: int("id").autoincrement().primaryKey(),
    teacherId: int("teacherId").notNull(),
    weekday: int("weekday").notNull(),
    startMinute: int("startMinute").notNull(),
    endMinute: int("endMinute").notNull(),
  },
  table => [index("availability_teacher_idx").on(table.teacherId)],
);

/** محادثة المساعد: contact = رقم المستخدم داخل المنصة، أو رقم الواتساب. */
export const assistantThreads = mysqlTable(
  "assistantThreads",
  {
    id: int("id").autoincrement().primaryKey(),
    channel: mysqlEnum("channel", ["app", "whatsapp"]).notNull(),
    contact: varchar("contact", { length: 32 }).notNull(),
    state: text("state"),
    /** لما يبقى true المساعد يسكت والإدارة هي اللي ترد. */
    needsHuman: boolean("needsHuman").default(false).notNull(),
    urgent: boolean("urgent").default(false).notNull(),
    lastInboundAt: timestamp("lastInboundAt").defaultNow().notNull(),
  },
  table => [uniqueIndex("assistant_thread_unique").on(table.channel, table.contact)],
);

export const assistantMessages = mysqlTable(
  "assistantMessages",
  {
    id: int("id").autoincrement().primaryKey(),
    threadId: int("threadId").notNull(),
    author: mysqlEnum("author", ["person", "assistant", "staff"]).notNull(),
    body: text("body").notNull(),
    /** رقم رسالة واتساب، عشان إعادة الإرسال من Meta ما تتعالجش مرتين. */
    externalId: varchar("externalId", { length: 190 }).unique(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  table => [index("assistant_messages_thread_idx").on(table.threadId, table.id)],
);

export const whatsappLinkCodes = mysqlTable("whatsappLinkCodes", {
  userId: int("userId").primaryKey(),
  code: varchar("code", { length: 12 }).notNull().unique(),
  expiresAt: timestamp("expiresAt").notNull(),
});

/** عروض الكفالة. نية تبرع بس: المنصة ما بتستلمش فلوس. */
export const pledges = mysqlTable("pledges", {
  id: int("id").autoincrement().primaryKey(),
  kind: mysqlEnum("kind", ["student", "teacher", "general"]).notNull(),
  donorType: mysqlEnum("donorType", ["individual", "organization"]).notNull(),
  name: varchar("name", { length: 160 }).notNull(),
  phone: varchar("phone", { length: 32 }).notNull(),
  onBehalfOf: varchar("onBehalfOf", { length: 160 }),
  note: varchar("note", { length: 1000 }),
  status: mysqlEnum("status", ["new", "contacted", "active", "closed"]).default("new").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;
export type UserRole = User["role"];
