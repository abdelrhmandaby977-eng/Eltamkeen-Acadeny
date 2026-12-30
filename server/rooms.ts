import { AccessToken, RoomServiceClient } from "livekit-server-sdk";
import { and, eq, isNotNull } from "drizzle-orm";
import { guardianStudentLinks, sessions, users, type User } from "../drizzle/schema";
import { ROOM_GRACE_MINUTES } from "../shared/const";
import { isMinor } from "../shared/time";
import { ENV } from "./_core/env";
import { getDb } from "./db";
import { UserError } from "./errors";

const configured = () => Boolean(ENV.livekitUrl && ENV.livekitKey && ENV.livekitSecret);
const service = () => new RoomServiceClient(ENV.livekitUrl.replace(/^ws/, "http"), ENV.livekitKey, ENV.livekitSecret);
export const roomName = (lessonId: number) => `lesson-${lessonId}`;

export type Seat = "teacher" | "student" | "observer";

/**
 * مين ليه مكان في الغرفة. المعلم والطالب المحجوزين فقط، وولي أمر الطالب القاصر كمتابع صامت.
 * الإدارة نفسها ملهاش مكان.
 */
export async function seatFor(actor: User, lessonId: number, now = new Date()) {
  const db = (await getDb())!;
  const [lesson] = await db.select().from(sessions).where(and(eq(sessions.id, lessonId), isNotNull(sessions.studentId))).limit(1);
  const denied = new UserError("الغرفة دي خاصة بالمعلم والطالب بتوعها فقط.", "FORBIDDEN");
  if (!lesson) throw denied;
  const [student] = await db.select().from(users).where(eq(users.id, lesson.studentId!)).limit(1);
  const minor = isMinor(student.birthDate, now);

  let seat: Seat | null = null;
  if (actor.id === lesson.teacherId) seat = "teacher";
  else if (actor.id === lesson.studentId) seat = "student";
  else if (actor.role === "guardian" && minor) {
    const [link] = await db.select({ id: guardianStudentLinks.id }).from(guardianStudentLinks)
      .where(and(eq(guardianStudentLinks.guardianId, actor.id), eq(guardianStudentLinks.studentId, student.id))).limit(1);
    if (link) seat = "observer";
  }
  if (!seat) throw denied;
  if (lesson.status !== "scheduled" && lesson.status !== "in_progress") throw new UserError("الحصة دي اتلغت أو انتهت.");
  const grace = ROOM_GRACE_MINUTES * 60_000;
  if (+now < +lesson.startsAt - grace) throw new UserError(`الغرفة بتفتح قبل الميعاد بـ${ROOM_GRACE_MINUTES} دقايق.`);
  const closesAt = new Date(+lesson.endsAt! + grace);
  if (now >= closesAt) throw new UserError("وقت الحصة انتهى.");
  return { lesson, seat, minor, closesAt };
}

export const grantFor = (seat: Seat, room: string) => ({
  room, roomJoin: true, canSubscribe: true,
  canPublish: seat !== "observer",
  canPublishData: false,
  canUpdateOwnMetadata: false,
  hidden: seat === "observer",
});

export async function joinRoom(actor: User, lessonId: number, now = new Date()) {
  const { lesson, seat, minor, closesAt } = await seatFor(actor, lessonId, now);
  if (!configured()) throw new UserError("خدمة الغرف لسه ما اتفعلتش على السيرفر.");
  const db = (await getDb())!;
  const room = roomName(lessonId);
  const guardians = minor ? await db.$count(guardianStudentLinks, eq(guardianStudentLinks.studentId, lesson.studentId!)) : 0;
  await service().createRoom({ name: room, maxParticipants: 2 + guardians, emptyTimeout: 300 });

  const token = new AccessToken(ENV.livekitKey, ENV.livekitSecret, {
    identity: `user-${actor.id}`, name: actor.name,
    ttl: Math.max(30, Math.min(600, Math.floor((+closesAt - +now) / 1000))),
  });
  token.addGrant(grantFor(seat, room));

  if (seat !== "observer") {
    const joined = seat === "teacher" ? "teacherJoinedAt" : "studentJoinedAt";
    await db.update(sessions).set({ [joined]: lesson[joined] ?? now, ...(seat === "teacher" ? { status: "in_progress" as const } : {}) }).where(eq(sessions.id, lessonId));
  }
  return {
    url: ENV.livekitUrl, token: await token.toJwt(), seat, closesAt,
    // المعلم بس اللي بيعرف إن ولي الأمر ممكن يتابع. الطالب ما بيرجعلهوش أي إشارة.
    ...(seat === "teacher" ? { guardianMayWatch: minor && guardians > 0 } : {}),
  };
}

export async function closeRoom(lessonId: number) {
  if (!configured()) return;
  try {
    await service().deleteRoom(roomName(lessonId));
  } catch (error: any) {
    if (error?.status !== 404 && error?.code !== "not_found") console.error("[rooms] تعذر قفل الغرفة", lessonId, error?.message);
  }
}
