import { drizzle } from "drizzle-orm/mysql2";

let _db: ReturnType<typeof drizzle> | null = null;

export async function getDb() {
  // التواريخ بتتخزن وتتقرأ UTC مهما كان توقيت السيرفر.
  // الاتصالات الخاملة بتتقفل بعد دقيقة، قبل ما السيرفر السحابي يقطعها هو.
  if (!_db && process.env.DATABASE_URL) _db = drizzle({ connection: { uri: process.env.DATABASE_URL, timezone: "Z", maxIdle: 2, idleTimeout: 60_000 } });
  return _db;
}
