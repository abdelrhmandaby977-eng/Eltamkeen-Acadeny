import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { eq, sql } from "drizzle-orm";
import { SignJWT, jwtVerify } from "jose";
import { teacherProfiles, users, guardianStudentLinks, type User } from "../drizzle/schema";
import { SESSION_MS } from "../shared/const";
import { ageOn, isMinor } from "../shared/time";
import { ENV } from "./_core/env";
import { getDb } from "./db";
import { UserError } from "./errors";

const scryptAsync = promisify(scrypt) as (p: string, s: Buffer, n: number) => Promise<Buffer>;

export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  return `${salt.toString("hex")}:${(await scryptAsync(password, salt, 64)).toString("hex")}`;
}
export async function verifyPassword(password: string, stored: string) {
  const [salt, hash] = stored.split(":");
  const expected = Buffer.from(hash, "hex");
  return timingSafeEqual(await scryptAsync(password, Buffer.from(salt, "hex"), 64), expected);
}

const key = () => new TextEncoder().encode(ENV.cookieSecret);

export const createSession = (user: Pick<User, "id" | "sessionVersion">) =>
  new SignJWT({ v: user.sessionVersion })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(String(user.id))
    .setExpirationTime(Math.floor((Date.now() + SESSION_MS) / 1000))
    .sign(key());

export async function userFromSession(token: string | undefined): Promise<User | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, key(), { algorithms: ["HS256"] });
    const db = await getDb();
    const [user] = await db!.select().from(users).where(eq(users.id, Number(payload.sub))).limit(1);
    if (!user || user.accountStatus === "suspended" || user.sessionVersion !== payload.v) return null;
    return user;
  } catch {
    return null;
  }
}

// حد لمحاولات الدخول في الذاكرة: كفاية لسيرفر واحد.
const attempts = new Map<string, { n: number; until: number }>();
export function throttle(bucket: string, max: number, windowMs: number) {
  const now = Date.now();
  if (attempts.size > 10_000) attempts.forEach((v, k) => v.until < now && attempts.delete(k));
  const a = attempts.get(bucket);
  if (!a || a.until < now) attempts.set(bucket, { n: 1, until: now + windowMs });
  else if (++a.n > max) throw new UserError("محاولات كتير. استنى شوية وجرب تاني.");
}

const dummyHash = hashPassword("not-a-real-password");

export async function login(loginName: string, password: string) {
  const db = await getDb();
  const [user] = await db!.select().from(users).where(eq(users.login, loginName.toLowerCase())).limit(1);
  // نفس الوقت ونفس الرسالة سواء الحساب موجود أو لأ.
  const ok = await verifyPassword(password, user?.passwordHash ?? (await dummyHash));
  if (!user || !ok) throw new UserError("بيانات الدخول غير صحيحة.");
  if (user.accountStatus === "suspended") throw new UserError("الحساب موقوف. تواصل مع الإدارة.");
  await db!.update(users).set({ lastSignedIn: new Date() }).where(eq(users.id, user.id));
  return user;
}

export const isDuplicate = (error: unknown): boolean =>
  !!error && typeof error === "object" &&
  ((error as any).code === "ER_DUP_ENTRY" || isDuplicate((error as any).cause));

export type RegisterInput = {
  role: "student" | "guardian" | "teacher";
  name: string; email: string; phone?: string; password: string;
  gender: "male" | "female"; birthDate?: string; credentials?: string; teachesChildren?: boolean;
};

export async function register(input: RegisterInput) {
  if (input.role === "student" && (!input.birthDate || ageOn(input.birthDate) < 18))
    throw new UserError("الطالب الأقل من 18 سنة لازم ولي أمره يسجله من حسابه.");
  if (input.role === "teacher" && !input.credentials) throw new UserError("اكتب مؤهلاتك وإجازاتك.");
  const passwordHash = await hashPassword(input.password);
  const db = await getDb();
  try {
    return await db!.transaction(async tx => {
      const [res] = await tx.insert(users).values({
        login: input.email.toLowerCase(), email: input.email.toLowerCase(), passwordHash,
        name: input.name, phone: input.phone || null, gender: input.gender, birthDate: input.birthDate || null,
        role: input.role, accountStatus: input.role === "teacher" ? "pending" : "active",
      });
      if (input.role === "teacher")
        await tx.insert(teacherProfiles).values({ teacherId: res.insertId, credentials: input.credentials!, teachesChildren: input.teachesChildren ?? true });
      return { id: res.insertId, sessionVersion: 1 };
    });
  } catch (error) {
    if (isDuplicate(error)) throw new UserError("الإيميل ده مسجل قبل كده.");
    throw error;
  }
}

export async function addChild(guardian: User, input: { name: string; username: string; password: string; gender: "male" | "female"; birthDate: string }) {
  if (ageOn(input.birthDate) >= 18) throw new UserError("اللي عنده 18 سنة أو أكتر يسجل بنفسه.");
  const passwordHash = await hashPassword(input.password);
  const db = await getDb();
  try {
    return await db!.transaction(async tx => {
      const [res] = await tx.insert(users).values({
        login: input.username.toLowerCase(), passwordHash, name: input.name,
        gender: input.gender, birthDate: input.birthDate, role: "student",
      });
      await tx.insert(guardianStudentLinks).values({ guardianId: guardian.id, studentId: res.insertId });
      return { id: res.insertId };
    });
  } catch (error) {
    if (isDuplicate(error)) throw new UserError("اسم المستخدم ده محجوز، اختار غيره.");
    throw error;
  }
}

/** القاصر حسابه بيعمله ولي أمره، فبنقوله على المتابعة أول ما يدخل بنفسه. */
export const needsWatchNotice = (user: User) => user.role === "student" && !user.watchNoticeAt && isMinor(user.birthDate);
export const ackWatchNotice = async (user: User) =>
  void (await (await getDb())!.update(users).set({ watchNoticeAt: new Date() }).where(eq(users.id, user.id)));

export async function setPassword(userId: number, password: string) {
  const db = await getDb();
  await db!.update(users)
    .set({ passwordHash: await hashPassword(password), sessionVersion: sql`${users.sessionVersion} + 1` })
    .where(eq(users.id, userId));
}
