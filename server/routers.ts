import { z } from "zod";
import * as admin from "./admin";
import * as assistant from "./assistant";
import * as atharDb from "./atharDb";
import * as auth from "./auth";
import { sessionCookie } from "./_core/cookies";
import { ENV } from "./_core/env";
import { protectedProcedure, publicProcedure, roleProcedure, router } from "./_core/trpc";
import { getDb } from "./db";
import { UserError } from "./errors";
import * as lessons from "./lessons";
import { joinRoom } from "./rooms";
import { createLinkCode, sendText, whatsappReady } from "./whatsapp";
import { COOKIE_NAME, SESSION_MS } from "../shared/const";
import { ageOn } from "../shared/time";

const staffProcedure = roleProcedure("admin", "teacher");
const adminProcedure = roleProcedure("admin");
const guardianProcedure = roleProcedure("guardian");

const id = z.number().int().positive();
const personName = z.string().trim().min(3).max(160);
const password = z.string().min(8, "كلمة السر 8 حروف على الأقل").max(200);
const phone = z.string().trim().regex(/^\+?[0-9 ]{8,20}$/, "رقم الموبايل غير صحيح");
const gender = z.enum(["male", "female"]);
const birthDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(v => !Number.isNaN(Date.parse(v)) && ageOn(v) >= 3 && ageOn(v) <= 110, "تاريخ الميلاد غير صحيح");

const circleInput = z.object({
  name: z.string().trim().min(3).max(160),
  mosqueName: z.string().trim().min(3).max(160),
  description: z.string().trim().max(2000).optional(),
  level: z.enum(["beginner", "intermediate", "advanced"]),
  teacherId: z.number().int().positive(),
  capacity: z.number().int().min(1).max(300),
  meetingSummary: z.string().trim().min(3).max(255),
});

export const appRouter = router({
  auth: router({
    me: publicProcedure.query(({ ctx }) => {
      if (!ctx.user) return null;
      const { id, name, role, gender, accountStatus } = ctx.user;
      return { id, name, role, gender, accountStatus, watchNotice: auth.needsWatchNotice(ctx.user) };
    }),
    login: publicProcedure.input(z.object({ login: z.string().trim().min(3).max(190), password: z.string().min(1).max(200) })).mutation(async ({ ctx, input }) => {
      auth.throttle(`ip:${ctx.req.ip}`, 40, 15 * 60_000);
      auth.throttle(`login:${ctx.req.ip}:${input.login.toLowerCase()}`, 8, 15 * 60_000);
      const user = await auth.login(input.login, input.password);
      ctx.res.cookie(COOKIE_NAME, await auth.createSession(user), { ...sessionCookie(), maxAge: SESSION_MS });
      return { role: user.role };
    }),
    register: publicProcedure.input(z.object({
      role: z.enum(["student", "guardian", "teacher"]),
      name: personName, email: z.string().trim().email().max(190), phone: phone.optional(),
      password, gender, birthDate: birthDate.optional(),
      credentials: z.string().trim().min(10).max(3000).optional(), teachesChildren: z.boolean().optional(),
      acceptPolicy: z.literal(true),
    })).mutation(async ({ ctx, input }) => {
      auth.throttle(`reg:${ctx.req.ip}`, 10, 60 * 60_000);
      const user = await auth.register(input);
      ctx.res.cookie(COOKIE_NAME, await auth.createSession(user), { ...sessionCookie(), maxAge: SESSION_MS });
      return { ok: true };
    }),
    ackWatchNotice: protectedProcedure.mutation(({ ctx }) => auth.ackWatchNotice(ctx.user)),
    logout: publicProcedure.mutation(({ ctx }) => {
      ctx.res.clearCookie(COOKIE_NAME, sessionCookie());
      return { success: true } as const;
    }),
  }),
  family: router({
    children: guardianProcedure.query(({ ctx }) => atharDb.listStudentsForUser(ctx.user)),
    addChild: guardianProcedure.input(z.object({
      name: personName, username: z.string().trim().regex(/^[a-zA-Z0-9_.]{4,30}$/, "اسم المستخدم حروف إنجليزي وأرقام بس، من 4 لـ30"),
      password, gender, birthDate,
    })).mutation(({ ctx, input }) => auth.addChild(ctx.user, input)),
    resetChildPassword: guardianProcedure.input(z.object({ studentId: id, password })).mutation(async ({ ctx, input }) => {
      await lessons.assertStudentAccess(ctx.user, input.studentId, (await getDb())!);
      await auth.setPassword(input.studentId, input.password);
    }),
  }),
  sponsorship: router({
    open: publicProcedure.query(() => ENV.donationsOpen),
    pledge: publicProcedure.input(z.object({
      kind: z.enum(["student", "teacher", "general"]), donorType: z.enum(["individual", "organization"]),
      name: personName, phone, onBehalfOf: z.string().trim().max(160).optional(), note: z.string().trim().max(1000).optional(),
    })).mutation(async ({ ctx, input }) => {
      if (!ENV.donationsOpen) throw new UserError("باب الكفالة لسه ما اتفتحش.", "FORBIDDEN");
      auth.throttle(`pledge:${ctx.req.ip}`, 5, 60 * 60_000);
      await admin.addPledge(input);
    }),
    list: adminProcedure.query(() => admin.listPledges()),
    setStatus: adminProcedure.input(z.object({ id, status: z.enum(["new", "contacted", "active", "closed"]) })).mutation(({ input }) => admin.setPledgeStatus(input.id, input.status)),
  }),
  lessons: router({
    roster: roleProcedure("teacher").query(({ ctx }) => lessons.listRoster(ctx.user.id)),
    list: protectedProcedure.query(({ ctx }) => lessons.listLessons(ctx.user)),
    slots: protectedProcedure.input(z.object({ studentId: id })).query(({ ctx, input }) => lessons.listOpenSlots(ctx.user, input.studentId)),
    book: protectedProcedure.input(z.object({ studentId: id, startsAt: z.date() })).mutation(({ ctx, input }) => lessons.bookLesson(ctx.user, input.studentId, input.startsAt)),
    cancel: protectedProcedure.input(z.object({ lessonId: id, reason: z.string().trim().max(300).optional() })).mutation(({ ctx, input }) => lessons.cancelLesson(ctx.user, input.lessonId, input.reason)),
    join: protectedProcedure.input(z.object({ lessonId: id })).mutation(({ ctx, input }) => {
      if (auth.needsWatchNotice(ctx.user)) throw new UserError("اقرا التنبيه اللي في صفحتك الرئيسية الأول.");
      return joinRoom(ctx.user, input.lessonId);
    }),
  }),
  assistant: router({
    thread: protectedProcedure.query(({ ctx }) => assistant.myThread(ctx.user)),
    send: protectedProcedure.input(z.object({ text: z.string().trim().min(1).max(1500) }))
      .mutation(({ ctx, input }) => assistant.handleMessage({ channel: "app", contact: String(ctx.user.id), user: ctx.user, text: input.text })),
    whatsapp: protectedProcedure.query(({ ctx }) => ({ ready: whatsappReady(), linked: Boolean(ctx.user.whatsapp) })),
    linkWhatsapp: protectedProcedure.mutation(({ ctx }) => {
      if (!whatsappReady()) throw new UserError("واتساب لسه مش متفعل.");
      auth.throttle(`wa:${ctx.user.id}`, 5, 60 * 60_000);
      return createLinkCode(ctx.user);
    }),
    inbox: adminProcedure.query(() => assistant.listInbox()),
    reply: adminProcedure.input(z.object({ threadId: id, body: z.string().trim().min(1).max(2000).optional(), close: z.boolean() }))
      .mutation(({ input }) => assistant.staffReply(input.threadId, input.body, input.close, sendText)),
  }),
  availability: router({
    get: roleProcedure("teacher").query(({ ctx }) => lessons.getAvailability(ctx.user.id)),
    set: roleProcedure("teacher").input(z.array(z.object({
      weekday: z.number().int().min(0).max(6),
      startMinute: z.number().int().min(0).max(1410).multipleOf(30),
      endMinute: z.number().int().min(30).max(1440).multipleOf(30),
    })).max(40)).mutation(({ ctx, input }) => lessons.setAvailability(ctx.user.id, input)),
  }),
  admin: router({
    teachers: adminProcedure.query(() => admin.listTeacherApplications()),
    decideTeacher: adminProcedure.input(z.object({ teacherId: id, approve: z.boolean(), maxStudents: z.number().int().min(1).max(100).default(10) }))
      .mutation(({ ctx, input }) => admin.decideTeacher(ctx.user, input)),
    users: adminProcedure.query(() => atharDb.listUsersForAdmin()),
    impact: adminProcedure.query(() => admin.impact()),
    changeTeacher: adminProcedure.input(z.object({ studentId: id })).mutation(({ input }) => lessons.releaseStudents({ studentId: input.studentId })),
    setSuspended: adminProcedure.input(z.object({ userId: id, suspended: z.boolean() })).mutation(({ ctx, input }) => admin.setSuspended(ctx.user, input.userId, input.suspended)),
  }),
  platform: router({
    dashboard: protectedProcedure.query(({ ctx }) => atharDb.getDashboard(ctx.user)),
    students: router({
      list: protectedProcedure.query(({ ctx }) => atharDb.listStudentsForUser(ctx.user)),
    }),
    teachers: adminProcedure.query(() => atharDb.listTeachers()),
    circles: router({
      list: protectedProcedure.query(({ ctx }) => atharDb.listCirclesForUser(ctx.user)),
      students: staffProcedure.input(z.object({ circleId: z.number().int().positive() })).query(async ({ ctx, input }) => {
        await atharDb.assertCircleManager(ctx.user, input.circleId);
        return atharDb.listCircleStudents(input.circleId);
      }),
      create: adminProcedure.input(circleInput).mutation(({ input }) => atharDb.createCircle(input)),
      update: staffProcedure
        .input(z.object({ circleId: z.number().int().positive(), name: z.string().trim().min(3).max(160).optional(), meetingSummary: z.string().trim().min(3).max(255).optional(), capacity: z.number().int().min(1).max(300).optional(), status: z.enum(["active", "paused", "completed"]).optional(), teacherId: z.number().int().positive().optional() }))
        .mutation(({ ctx, input }) => atharDb.updateCircle(ctx.user, input)),
      enroll: adminProcedure
        .input(z.object({ circleId: z.number().int().positive(), studentId: z.number().int().positive() }))
        .mutation(({ input }) => atharDb.enrollStudent(input.circleId, input.studentId)),
    }),
    sessions: router({
      list: staffProcedure.query(({ ctx }) => atharDb.listSessionsForUser(ctx.user)),
      create: staffProcedure
        .input(z.object({ circleId: z.number().int().positive(), title: z.string().trim().min(3).max(180), startsAt: z.coerce.date(), endsAt: z.coerce.date().optional(), notes: z.string().trim().max(2000).optional() }))
        .mutation(({ ctx, input }) => atharDb.createSession(ctx.user, input)),
    }),
    attendance: router({
      record: staffProcedure
        .input(z.object({ sessionId: z.number().int().positive(), studentId: z.number().int().positive(), status: z.enum(["present", "absent", "late", "excused"]), notes: z.string().trim().max(500).optional() }))
        .mutation(({ ctx, input }) => atharDb.recordAttendance(ctx.user, input)),
    }),
    progress: router({
      list: protectedProcedure.query(({ ctx }) => atharDb.listRecentProgressForUser(ctx.user)),
      record: staffProcedure
        .input(z.object({
          circleId: z.number().int().positive(),
          studentId: z.number().int().positive(),
          memorizationFrom: z.string().trim().max(120).optional(),
          memorizationTo: z.string().trim().max(120).optional(),
          revisionFrom: z.string().trim().max(120).optional(),
          revisionTo: z.string().trim().max(120).optional(),
          tajweedGrade: z.enum(["excellent", "very_good", "good", "needs_support"]).optional(),
          notes: z.string().trim().max(2000).optional(),
        }))
        .mutation(({ ctx, input }) => atharDb.recordProgress(ctx.user, input)),
    }),
    tasks: router({
      list: protectedProcedure.query(({ ctx }) => atharDb.listTasksForUser(ctx.user)),
      create: staffProcedure
        .input(z.object({
          circleId: z.number().int().positive(),
          studentId: z.number().int().positive().optional(),
          title: z.string().trim().min(3).max(200),
          description: z.string().trim().max(2000).optional(),
          taskType: z.enum(["memorization", "revision", "practice", "challenge"]),
          dueAt: z.coerce.date().optional(),
          pointsAvailable: z.number().int().min(0).max(1000),
        }))
        .mutation(({ ctx, input }) => atharDb.createTask(ctx.user, input)),
    }),
    completeTask: staffProcedure.input(z.object({ taskId: id })).mutation(({ ctx, input }) => atharDb.completeTask(ctx.user, input.taskId)),
    points: router({
      list: protectedProcedure.query(({ ctx }) => atharDb.listPointEntriesForUser(ctx.user)),
    }),
    notifications: router({
      list: protectedProcedure.query(({ ctx }) => atharDb.listNotifications(ctx.user.id)),
      markAllRead: protectedProcedure.mutation(({ ctx }) => atharDb.markAllNotificationsRead(ctx.user.id)),
      markRead: protectedProcedure
        .input(z.object({ notificationId: z.number().int().positive() }))
        .mutation(({ ctx, input }) => atharDb.markNotificationRead(ctx.user.id, input.notificationId)),
    }),
    messages: router({
      list: protectedProcedure.query(({ ctx }) => atharDb.listMessagesForUser(ctx.user.id)),
      recipients: protectedProcedure.query(({ ctx }) => atharDb.listMessageRecipients(ctx.user)),
      markIncomingRead: protectedProcedure.mutation(({ ctx }) => atharDb.markIncomingMessagesRead(ctx.user.id)),
      send: protectedProcedure
        .input(z.object({ recipientId: z.number().int().positive(), body: z.string().trim().min(1).max(2000) }))
        .mutation(({ ctx, input }) => atharDb.sendMessage(ctx.user, input.recipientId, input.body)),
    }),
  }),
});

export type AppRouter = typeof appRouter;
