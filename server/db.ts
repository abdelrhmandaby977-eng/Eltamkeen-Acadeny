import { drizzle } from "drizzle-orm/mysql2";

let _db: ReturnType<typeof drizzle> | null = null;

export async function getDb() {
  // التواريخ بتتخزن وتتقرأ UTC مهما كان توقيت السيرفر.
  if (!_db && process.env.DATABASE_URL) _db = drizzle({ connection: { uri: process.env.DATABASE_URL, timezone: "Z" } });
  return _db;
}
