import { and, asc, count, eq, gt, gte, inArray, isNotNull, lt, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/mysql-core";
import { circles, enrollments, guardianStudentLinks, notifications, sessions, teacherAvailability, teacherProfiles, users, type User } from "../drizzle/schema";
import { ACADEMY_TZ, LESSON_MINUTES, MAX_UPCOMING_LESSONS } from "../shared/const";
import { cairoParts, cairoToUtc, isMinor } from "../shared/time";
import { isDuplicate } from "./auth";
import { getDb } from "./db";
import { UserError } from "./errors";
import { closeRoom } from "./rooms";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;
type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
type Window = { weekday: number; startMinute: number; endMinute: number };

const BOOKING_DAYS = 14;
const MIN_NOTICE_MS = 60 * 60_000;
const db = async () => (await getDb())!;
const slotKey = (userId: number, startsAt: Date) => `${userId}:${startsAt.getTime() / 60_000}`;

export function expandSlots(windows: Window[], from: Date, days = BOOKING_DAYS): Date[] {
  const today = cairoParts(from);
  const slots: Date[] = [];
  for (let i = 0; i <= days; i++) {
    const day = new Date(Date.UTC(today.year, today.month - 1, today.day + i));
    for (const w of windows) {
      if (w.weekday !== day.getUTCDay()) continue;
      for (let m = w.startMinute; m + LESSON_MINUTES <= w.endMinute; m += LESSON_MINUTES) {
        const at = cairoToUtc(day.getUTCFullYear(), day.getUTCMonth() + 1, day.getUTCDate(), m);
        if (at && at.getTime() >= from.getTime() + MIN_NOTICE_MS) slots.push(at);
      }
    }
  }
  return slots.sort((a, b) => +a - +b);
}

export async function getAvailability(teacherId: number) {
  return (await db()).select().from(teacherAvailability).where(eq(teacherAvailability.teacherId, teacherId))
    .orderBy(teacherAvailability.weekday, teacherAvailability.startMinute);
}

export async function setAvailability(teacherId: number, windows: Window[]) {
  const sorted = [...windows].sort((a, b) => a.weekday - b.weekday || a.startMinute - b.startMinute);
  sorted.forEach((w, i) => {
    if (w.endMinute <= w.startMinute) throw new UserError("نهاية الميعاد لازم تكون بعد بدايته.");
    const prev = sorted[i - 1];
    if (prev && prev.weekday === w.weekday && prev.endMinute > w.startMinute) throw new UserError("فيه ميعادين متداخلين في نفس اليوم.");
  });
  await (await db()).transaction(async tx => {
    await tx.delete(teacherAvailability).where(eq(teacherAvailability.teacherId, teacherId));
    if (sorted.length) await tx.insert(teacherAvailability).values(sorted.map(w => ({ teacherId, ...w })));
  });
}

/** الطالب نفسه، أو ولي أمره، أو الإدارة. */
export async function assertStudentAccess(actor: User, studentId: number, d: Db | Tx) {
  const [student] = await d.select().from(users).where(and(eq(users.id, studentId), eq(users.role, "student"))).limit(1);
  const denied = new UserError("لا تملك صلاحية على حساب هذا الطالب.", "FORBIDDEN");
  if (!student || student.accountStatus !== "active") throw denied;
  if (actor.role === "admin" || actor.id === studentId) return student;
  if (actor.role !== "guardian") throw denied;
  const [link] = await d.select({ id: guardianStudentLinks.id }).from(guardianStudentLinks)
    .where(and(eq(guardianStudentLinks.guardianId, actor.id), eq(guardianStudentLinks.studentId, studentId))).limit(1);
  if (!link) throw denied;
  return student;
}

async function assignment(studentId: number, d: Db | Tx) {
  const [row] = await d.select({ circleId: circles.id, teacherId: circles.teacherId, teacherName: users.name, teacherStatus: users.accountStatus })
    .from(enrollments).innerJoin(circles, eq(enrollments.circleId, circles.id)).innerJoin(users, eq(circles.teacherId, users.id))
    .where(and(eq(enrollments.studentId, studentId), eq(enrollments.status, "active"), eq(circles.kind, "private"), eq(circles.status, "active"))).limit(1);
  return row;
}

/** قاعدة التوزيع: نفس النوع دايماً، والأطفال لمعلم بيدرّس أطفال، والأقل طلاباً الأول. */
async function eligibleTeachers(student: User, d: Db | Tx) {
  const load = sql<number>`(select count(*) from ${circles} where ${circles.teacherId} = ${users.id} and ${circles.kind} = 'private' and ${circles.status} = 'active')`;
  return d.select({ id: users.id, name: users.name, load }).from(users).innerJoin(teacherProfiles, eq(teacherProfiles.teacherId, users.id))
    .where(and(
      eq(users.role, "teacher"), eq(users.accountStatus, "active"), isNotNull(teacherProfiles.approvedAt), eq(users.gender, student.gender),
      isMinor(student.birthDate) ? eq(teacherProfiles.teachesChildren, true) : undefined,
      sql`${load} < ${teacherProfiles.maxStudents}`,
      // بعد ما الإدارة تنقل طالب، ما يرجعش لنفس المعلم تاني.
      sql`not exists (select 1 from ${enrollments} inner join ${circles} on ${enrollments.circleId} = ${circles.id} where ${circles.kind} = 'private' and ${circles.teacherId} = ${users.id} and ${enrollments.studentId} = ${student.id} and ${enrollments.status} = 'withdrawn')`,
    )).orderBy(load, users.id);
}

async function openSlots(teacherIds: number[], now: Date, d: Db | Tx) {
  const result = new Map<number, Date[]>();
  if (!teacherIds.length) return result;
  const windows = await d.select().from(teacherAvailability).where(inArray(teacherAvailability.teacherId, teacherIds));
  // ميعاد اعتذر عنه المعلم بيفضل محجوز (teacherSlot) عشان ما يتعرضش على حد تاني.
  const taken = await d.select({ slot: sessions.teacherSlot }).from(sessions)
    .where(and(inArray(sessions.teacherId, teacherIds), gte(sessions.startsAt, now), isNotNull(sessions.teacherSlot)));
  const busy = new Set(taken.map(t => t.slot));
  for (const id of teacherIds) {
    result.set(id, expandSlots(windows.filter(w => w.teacherId === id), now).filter(at => !busy.has(slotKey(id, at))));
  }
  return result;
}

export async function listOpenSlots(actor: User, studentId: number, now = new Date()) {
  const d = await db();
  const student = await assertStudentAccess(actor, studentId, d);
  const current = await assignment(studentId, d);
  const ids = current ? (current.teacherStatus === "active" ? [current.teacherId] : []) : (await eligibleTeachers(student, d)).map(t => t.id);
  const slots = await openSlots(ids, now, d);
  const unique = new Set<number>();
  slots.forEach(list => list.forEach(at => unique.add(+at)));
  return { teacherName: current?.teacherName ?? null, slots: Array.from(unique).sort((a, b) => a - b).map(t => new Date(t)) };
}

/** بعد ما ناخد القفل لازم نقرا آخر حالة، مش لقطة من بداية العملية (TiDB بياخد اللقطة من الأول). */
const FRESH_READS = { isolationLevel: "read committed" } as const;

export async function bookLesson(actor: User, studentId: number, startsAt: Date, now = new Date()) {
  const d = await db();
  try {
    return await d.transaction(async tx => {
      // قفل على الطالب: طلبين مع بعض ما يعملوش معلمين مختلفين لنفس الطالب.
      await tx.select({ id: users.id }).from(users).where(eq(users.id, studentId)).for("update");
      const student = await assertStudentAccess(actor, studentId, tx);
      const [{ n }] = await tx.select({ n: count() }).from(sessions)
        .where(and(eq(sessions.studentId, studentId), eq(sessions.status, "scheduled"), gt(sessions.startsAt, now)));
      if (n >= MAX_UPCOMING_LESSONS) throw new UserError(`أقصى عدد حصص محجوزة مقدماً هو ${MAX_UPCOMING_LESSONS}، عشان الكل ياخد فرصته.`);

      let current = await assignment(studentId, tx);
      const candidates = current ? [{ id: current.teacherId, name: current.teacherName }] : await eligibleTeachers(student, tx);
      const slots = await openSlots(candidates.map(c => c.id), now, tx);
      const teacher = current?.teacherStatus === "suspended" ? undefined : candidates.find(c => slots.get(c.id)!.some(at => +at === +startsAt));
      if (!teacher) throw new UserError("الميعاد ده مبقاش متاح. اختار ميعاد تاني.");

      if (!current) {
        // قفل على المعلم وإعادة العد، عشان ما يعديش الحد الأقصى لطلابه.
        await tx.select({ id: teacherProfiles.teacherId }).from(teacherProfiles).where(eq(teacherProfiles.teacherId, teacher.id)).for("update");
        const [room] = await tx.select({ n: sql<number>`(select count(*) from ${circles} where ${circles.teacherId} = ${teacher.id} and ${circles.kind} = 'private' and ${circles.status} = 'active' for update)`, max: teacherProfiles.maxStudents })
          .from(teacherProfiles).where(eq(teacherProfiles.teacherId, teacher.id));
        if (Number(room.n) >= room.max) throw new UserError("الميعاد ده مبقاش متاح. اختار ميعاد تاني.");
        const [c] = await tx.insert(circles).values({
          kind: "private", name: `حصص ${student.name}`, mosqueName: "عن بُعد", teacherId: teacher.id, capacity: 1, meetingSummary: "حسب الحجز",
        });
        await tx.insert(enrollments).values({ circleId: c.insertId, studentId });
        current = { circleId: c.insertId, teacherId: teacher.id, teacherName: teacher.name, teacherStatus: "active" };
      }
      const [res] = await tx.insert(sessions).values({
        circleId: current.circleId, teacherId: teacher.id, studentId, title: "حصة فردية",
        startsAt, endsAt: new Date(+startsAt + LESSON_MINUTES * 60_000),
        teacherSlot: slotKey(teacher.id, startsAt), studentSlot: slotKey(studentId, startsAt),
      });
      const when = formatWhen(startsAt);
      await notify(tx, [teacher.id], "حصة جديدة", `${student.name} حجز حصة ${when}.`);
      await notify(tx, await familyOf(studentId, tx), "تم حجز الحصة", `حصة ${student.name} مع ${teacher.name} ${when}.`);
      return { id: res.insertId, teacherName: teacher.name, startsAt };
    }, FRESH_READS);
  } catch (error) {
    if (isDuplicate(error)) throw new UserError("الميعاد ده اتحجز حالاً. اختار ميعاد تاني.");
    throw error;
  }
}

export const formatWhen = (at: Date) =>
  new Intl.DateTimeFormat("ar-EG", { timeZone: ACADEMY_TZ, weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit" }).format(at) + " بتوقيت القاهرة";

async function familyOf(studentId: number, d: Db | Tx) {
  const rows = await d.select({ id: guardianStudentLinks.guardianId }).from(guardianStudentLinks).where(eq(guardianStudentLinks.studentId, studentId));
  return [studentId, ...rows.map(r => r.id)];
}

async function notify(d: Db | Tx, recipients: number[], title: string, body: string) {
  await d.insert(notifications).values(recipients.map(recipientId => ({ recipientId, title, body, type: "lesson" as const, href: "/lessons" })));
}

export function postponedMessage(startsAt: Date, now = new Date()) {
  const a = cairoParts(startsAt), b = cairoParts(now);
  const isToday = a.year === b.year && a.month === b.month && a.day === b.day;
  return isToday
    ? "حصة النهاردة اتأجلت لظروف قهرية. ادخل على صفحة الحصص واختار ميعاد بديل."
    : `حصة ${formatWhen(startsAt)} اتأجلت لظروف قهرية. ادخل على صفحة الحصص واختار ميعاد بديل.`;
}

export async function cancelLesson(actor: User, lessonId: number, reason?: string, now = new Date()) {
  const d = await db();
  await d.transaction(async tx => {
    const [lesson] = await tx.select().from(sessions).where(and(eq(sessions.id, lessonId), isNotNull(sessions.studentId))).for("update");
    if (!lesson) throw new UserError("الحصة غير موجودة.", "NOT_FOUND");
    const byStaff = actor.role === "admin" || actor.id === lesson.teacherId;
    if (!byStaff) await assertStudentAccess(actor, lesson.studentId!, tx);
    if (lesson.status !== "scheduled" || lesson.endsAt! <= now) throw new UserError("الحصة دي بدأت أو انتهت أو اتلغت قبل كده.");
    await tx.update(sessions).set({
      status: "cancelled", cancelledById: actor.id, cancelReason: reason || null, studentSlot: null,
      teacherSlot: byStaff ? lesson.teacherSlot : null,
    }).where(eq(sessions.id, lessonId));
    if (byStaff) {
      // السبب الخاص بالمعلم بيفضل للإدارة، والطالب بيوصله إنها ظروف قهرية بس.
      await notify(tx, await familyOf(lesson.studentId!, tx), "الحصة اتأجلت", postponedMessage(lesson.startsAt, now));
      if (actor.role === "admin") await notify(tx, [lesson.teacherId], "الحصة اتأجلت", `الإدارة أجلت حصة ${formatWhen(lesson.startsAt)}.`);
    } else {
      await notify(tx, [lesson.teacherId], "الطالب اعتذر", `اتلغت حصة ${formatWhen(lesson.startsAt)}، والميعاد رجع متاح.`);
    }
  });
  await closeRoom(lessonId);
}

export async function listLessons(actor: User, now = new Date()) {
  const d = await db();
  const teacher = alias(users, "teacher"), student = alias(users, "student");
  const mine = actor.role === "teacher" ? eq(sessions.teacherId, actor.id)
    : actor.role === "student" ? eq(sessions.studentId, actor.id)
    : actor.role === "guardian" ? inArray(sessions.studentId, d.select({ id: guardianStudentLinks.studentId }).from(guardianStudentLinks).where(eq(guardianStudentLinks.guardianId, actor.id)))
    : undefined;
  const rows = await d.select({
    id: sessions.id, circleId: sessions.circleId, startsAt: sessions.startsAt, endsAt: sessions.endsAt, status: sessions.status, cancelReason: sessions.cancelReason,
    studentId: sessions.studentId, studentName: student.name, studentBirthDate: student.birthDate, teacherName: teacher.name,
  }).from(sessions).innerJoin(teacher, eq(sessions.teacherId, teacher.id)).innerJoin(student, eq(sessions.studentId, student.id))
    .where(and(mine, gte(sessions.startsAt, new Date(+now - 30 * 86_400_000)))).orderBy(asc(sessions.startsAt)).limit(300);
  const staff = actor.role === "admin" || actor.role === "teacher";
  return rows.map(({ cancelReason, studentBirthDate, ...r }) => ({
    ...r,
    cancelReason: staff ? cancelReason : null,
    studentIsMinor: staff || actor.role === "guardian" ? isMinor(studentBirthDate) : null,
  }));
}

/** بيقفل الحصص اللي خلص وقتها ويرجع أرقامها عشان غرفها تتقفل. */
export async function finishEndedLessons(cutoff: Date) {
  const d = await db();
  const ended = await d.select({ id: sessions.id }).from(sessions)
    .where(and(isNotNull(sessions.studentId), or(eq(sessions.status, "scheduled"), eq(sessions.status, "in_progress")), lt(sessions.endsAt, cutoff)));
  if (!ended.length) return [];
  const ids = ended.map(e => e.id);
  await d.update(sessions).set({
    status: sql`if(${sessions.teacherJoinedAt} is not null and ${sessions.studentJoinedAt} is not null, 'completed', 'missed')`,
  }).where(inArray(sessions.id, ids));
  return ids;
}

/** طلاب المعلم الحاليين، لتسجيل المتابعة والمهام. */
export async function listRoster(teacherId: number) {
  return (await db()).select({ circleId: circles.id, studentId: users.id, studentName: users.name }).from(enrollments)
    .innerJoin(circles, eq(enrollments.circleId, circles.id)).innerJoin(users, eq(enrollments.studentId, users.id))
    .where(and(eq(circles.teacherId, teacherId), eq(circles.status, "active"), eq(enrollments.status, "active"))).orderBy(users.name);
}

/**
 * فك ارتباط الطلاب بمعلمهم (إيقاف المعلم، أو الإدارة نقلت طالب). حصصهم الجاية بتتلغي ويتبلغوا،
 * والحجز الجاي بيوزعهم على معلم تاني.
 */
export async function releaseStudents(who: { teacherId: number } | { studentId: number }) {
  const d = await db();
  const isTeacher = "teacherId" in who;
  const closed = await d.transaction(async tx => {
    const links = await tx.select({ circleId: circles.id, enrollmentId: enrollments.id }).from(enrollments).innerJoin(circles, eq(enrollments.circleId, circles.id))
      .where(and(eq(circles.kind, "private"), eq(circles.status, "active"), isTeacher ? eq(circles.teacherId, who.teacherId) : eq(enrollments.studentId, who.studentId)));
    if (links.length) {
      await tx.update(circles).set({ status: "completed" }).where(inArray(circles.id, links.map(l => l.circleId)));
      await tx.update(enrollments).set({ status: "withdrawn" }).where(inArray(enrollments.id, links.map(l => l.enrollmentId)));
    }
    const open = await tx.select().from(sessions).where(and(
      isTeacher ? eq(sessions.teacherId, who.teacherId) : eq(sessions.studentId, who.studentId),
      isNotNull(sessions.studentId), inArray(sessions.status, ["scheduled", "in_progress"]),
    )).for("update");
    for (const lesson of open) {
      await tx.update(sessions).set({ status: "cancelled", studentSlot: null, teacherSlot: isTeacher ? lesson.teacherSlot : null }).where(eq(sessions.id, lesson.id));
      await notify(tx, await familyOf(lesson.studentId!, tx), "الحصة اتأجلت", postponedMessage(lesson.startsAt));
      if (!isTeacher) await notify(tx, [lesson.teacherId], "حصة اتلغت", `الإدارة نقلت الطالب لمعلم تاني. اتلغت حصة ${formatWhen(lesson.startsAt)}.`);
    }
    return open.map(l => l.id);
  }, FRESH_READS);
  await Promise.all(closed.map(closeRoom));
}
