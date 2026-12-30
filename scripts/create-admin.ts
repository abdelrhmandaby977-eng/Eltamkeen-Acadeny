/** أول حساب إدارة: ADMIN_EMAIL=.. ADMIN_NAME=.. ADMIN_GENDER=male|female pnpm admin:create (كلمة السر بتتولد وتظهر مرة واحدة). */
import "dotenv/config";
import { randomBytes } from "node:crypto";
import { users } from "../drizzle/schema";
import { hashPassword } from "../server/auth";
import { getDb } from "../server/db";

const { ADMIN_EMAIL, ADMIN_NAME, ADMIN_GENDER } = process.env;
if (!ADMIN_EMAIL || !ADMIN_NAME || !["male", "female"].includes(ADMIN_GENDER ?? "")) throw new Error("محتاج ADMIN_EMAIL و ADMIN_NAME و ADMIN_GENDER");
const password = process.env.ADMIN_PASSWORD || randomBytes(12).toString("base64url");
await (await getDb())!.insert(users).values({ login: ADMIN_EMAIL.toLowerCase(), email: ADMIN_EMAIL.toLowerCase(), name: ADMIN_NAME, gender: ADMIN_GENDER as "male" | "female", role: "admin", passwordHash: await hashPassword(password) });
console.log(process.env.ADMIN_PASSWORD ? "تم." : `كلمة السر (احفظها دلوقتي): ${password}`);
process.exit(0);
