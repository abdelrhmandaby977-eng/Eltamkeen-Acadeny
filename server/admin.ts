import { and, desc, eq, isNotNull, sql } from "drizzle-orm";
import { pledges, sessions, teacherProfiles, users, type User } from "../drizzle/schema";
import { getDb } from "./db";
import { LESSON_MINUTES } from "../shared/const";
import { UserError } from "./errors";
import { releaseStudents } from "./lessons";

export async function listTeacherApplications() {
  return (await getDb())!.select({
    id: users.id, name: users.name, email: users.email, phone: users.phone, gender: users.gender, status: users.accountStatus,
    credentials: teacherProfiles.credentials, teachesChildren: teacherProfiles.teachesChildren, maxStudents: teacherProfiles.maxStudents, approvedAt: teacherProfiles.approvedAt,
  }).from(users).innerJoin(teacherProfiles, eq(teacherProfiles.teacherId, users.id)).where(eq(users.role, "teacher")).orderBy(desc(users.createdAt));
}

export async function decideTeacher(actor: User, input: { teacherId: number; approve: boolean; maxStudents: number }) {
  await (await getDb())!.transaction(async tx => {
    const [res] = await tx.update(users).set({ accountStatus: input.approve ? "active" : "suspended" })
      .where(and(eq(users.id, input.teacherId), eq(users.role, "teacher"), eq(users.accountStatus, "pending")));
    if (!res.affectedRows) throw new UserError("الطلب ده اتراجع قبل كده.");
    if (input.approve)
      await tx.update(teacherProfiles).set({ approvedAt: new Date(), approvedById: actor.id, maxStudents: input.maxStudents }).where(eq(teacherProfiles.teacherId, input.teacherId));
  });
}

export async function setSuspended(actor: User, userId: number, suspended: boolean) {
  if (actor.id === userId) throw new UserError("ما ينفعش توقف حسابك.");
  const db = (await getDb())!;
  const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  if (!user) throw new UserError("الحساب غير موجود.", "NOT_FOUND");
  if (user.role === "teacher" && !suspended) {
    const [profile] = await db.select().from(teacherProfiles).where(eq(teacherProfiles.teacherId, userId)).limit(1);
    if (!profile?.approvedAt) throw new UserError("المعلم ده لازم يتوافق على طلبه الأول.");
  }
  await db.update(users).set({ accountStatus: suspended ? "suspended" : "active", sessionVersion: sql`${users.sessionVersion} + 1` }).where(eq(users.id, userId));
  if (suspended && user.role === "teacher") await releaseStudents({ teacherId: userId });
}

/** أرقام فعلية تتعرض على المؤسسات. */
export async function impact() {
  const db = (await getDb())!;
  const active = (role: "student" | "teacher") => db.$count(users, and(eq(users.role, role), eq(users.accountStatus, "active")));
  const [students, teachers, pendingTeachers, lessonsDone] = await Promise.all([
    active("student"), active("teacher"),
    db.$count(users, and(eq(users.role, "teacher"), eq(users.accountStatus, "pending"))),
    db.$count(sessions, and(isNotNull(sessions.studentId), eq(sessions.status, "completed"))),
  ]);
  return { students, teachers, pendingTeachers, lessonsDone, teachingHours: (lessonsDone * LESSON_MINUTES) / 60 };
}

export type PledgeInput = Pick<typeof pledges.$inferInsert, "kind" | "donorType" | "name" | "phone" | "onBehalfOf" | "note">;
export const addPledge = async (input: PledgeInput) => void (await (await getDb())!.insert(pledges).values(input));
export const listPledges = async () => (await getDb())!.select().from(pledges).orderBy(desc(pledges.id)).limit(200);
export const setPledgeStatus = async (id: number, status: "new" | "contacted" | "active" | "closed") =>
  void (await (await getDb())!.update(pledges).set({ status }).where(eq(pledges.id, id)));
