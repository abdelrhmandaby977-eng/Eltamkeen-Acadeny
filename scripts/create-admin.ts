/**
 * أول حساب إدارة: ADMIN_EMAIL=.. ADMIN_NAME=.. ADMIN_GENDER=male|female pnpm admin:create
 * من غير ADMIN_PASSWORD كلمة السر بتتولد وتظهر مرة واحدة.
 * مع --if-missing (للاستضافات اللي مفيهاش Terminal) بيشتغل بس لو مفيش مدير، وكلمة السر لازم تيجي من ADMIN_PASSWORD وما بتتكتبش في السجل.
 */
import "dotenv/config";
import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { users } from "../drizzle/schema";
import { hashPassword } from "../server/auth";
import { getDb } from "../server/db";

const { ADMIN_EMAIL, ADMIN_NAME, ADMIN_GENDER, ADMIN_PASSWORD } = process.env;
const db = (await getDb())!;
const ifMissing = process.argv.includes("--if-missing");
if (ifMissing && (!ADMIN_EMAIL || (await db.$count(users, eq(users.role, "admin"))) > 0)) process.exit(0);
if (!ADMIN_EMAIL || !ADMIN_NAME || !["male", "female"].includes(ADMIN_GENDER ?? "")) throw new Error("محتاج ADMIN_EMAIL و ADMIN_NAME و ADMIN_GENDER");
if (ifMissing && (ADMIN_PASSWORD ?? "").length < 12) throw new Error("ADMIN_PASSWORD لازم تكون 12 حرف على الأقل.");
const password = ADMIN_PASSWORD || randomBytes(12).toString("base64url");
await db.insert(users).values({ login: ADMIN_EMAIL.toLowerCase(), email: ADMIN_EMAIL.toLowerCase(), name: ADMIN_NAME, gender: ADMIN_GENDER as "male" | "female", role: "admin", passwordHash: await hashPassword(password) });
console.log(ADMIN_PASSWORD ? "حساب الإدارة اتعمل." : `كلمة السر (احفظها دلوقتي): ${password}`);
process.exit(0);
