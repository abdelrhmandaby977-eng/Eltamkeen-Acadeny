import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { and, asc, eq, gt, gte, isNotNull } from "drizzle-orm";
import express, { type Express } from "express";
import { assistantThreads, notifications, users, whatsappLinkCodes, type User } from "../drizzle/schema";
import { ENV } from "./_core/env";
import { handleMessage, normalize } from "./assistant";
import { isDuplicate } from "./auth";
import { getDb } from "./db";
import { UserError } from "./errors";

const API = "https://graph.facebook.com/v26.0";
export const whatsappReady = () => Boolean(ENV.waToken && ENV.waPhoneId && ENV.waAppSecret && ENV.waVerifyToken);

export function validSignature(raw: Buffer, header: string | undefined, secret: string) {
  if (!secret || !header?.startsWith("sha256=")) return false;
  const expected = createHmac("sha256", secret).update(raw).digest();
  const given = Buffer.from(header.slice(7), "hex");
  return given.length === expected.length && timingSafeEqual(given, expected);
}

async function send(to: string, payload: object) {
  const res = await fetch(`${API}/${ENV.waPhoneId}/messages`, {
    method: "POST", signal: AbortSignal.timeout(15_000),
    headers: { Authorization: `Bearer ${ENV.waToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({ messaging_product: "whatsapp", to, ...payload }),
  });
  if (!res.ok) throw new Error(`whatsapp ${res.status}: ${(await res.text()).slice(0, 300)}`);
}
export const sendText = async (to: string, body: string) => {
  if (!whatsappReady()) throw new UserError("واتساب لسه مش متفعل.");
  await send(to, { type: "text", text: { body: body.slice(0, 4000) } });
};

export async function createLinkCode(user: User) {
  const db = (await getDb())!;
  const code = String(randomInt(10_000_000, 100_000_000));
  const expiresAt = new Date(Date.now() + 15 * 60_000);
  await db.insert(whatsappLinkCodes).values({ userId: user.id, code, expiresAt }).onDuplicateKeyUpdate({ set: { code, expiresAt } });
  return { code, number: ENV.waNumber };
}

/** بيرجع رد لو الرسالة كود ربط، وإلا null. */
export async function tryLink(from: string, text: string): Promise<string | null> {
  const code = normalize(text).match(/^(?:ربط\s*)?(\d{8})$/)?.[1];
  if (!code) return null;
  const db = (await getDb())!;
  const [row] = await db.select().from(whatsappLinkCodes).where(and(eq(whatsappLinkCodes.code, code), gt(whatsappLinkCodes.expiresAt, new Date())));
  if (!row) return "الكود غلط أو وقته خلص. اطلب كود جديد من صفحة المساعد على المنصة.";
  try {
    await db.transaction(async tx => {
      await tx.update(users).set({ whatsapp: null }).where(eq(users.whatsapp, from));
      await tx.update(users).set({ whatsapp: from }).where(eq(users.id, row.userId));
      await tx.delete(whatsappLinkCodes).where(eq(whatsappLinkCodes.userId, row.userId));
    });
  } catch (error) {
    if (isDuplicate(error)) return "حصلت مشكلة في الربط. جرب تاني.";
    throw error;
  }
  return "تم ربط واتساب بحسابك. اكتب: احجز، أو حصصي، أو اعتذر.";
}

export async function receive(message: { id: string; from: string; type: string; text?: { body: string } }) {
  if (message.type !== "text" || !message.text) return sendText(message.from, "بقدر أقرا الرسايل المكتوبة بس. اكتبلي طلبك.");
  const linked = await tryLink(message.from, message.text.body);
  if (linked) return sendText(message.from, linked);
  const [user] = await (await getDb())!.select().from(users).where(eq(users.whatsapp, message.from)).limit(1);
  if (user?.accountStatus === "suspended") return;
  const reply = await handleMessage({ channel: "whatsapp", contact: message.from, user: user ?? null, text: message.text.body, externalId: message.id });
  if (reply) await sendText(message.from, reply);
}

export function registerWhatsapp(app: Express) {
  app.get("/api/whatsapp", (req, res) => {
    if (ENV.waVerifyToken && req.query["hub.verify_token"] === ENV.waVerifyToken) res.type("text/plain").send(String(req.query["hub.challenge"] ?? ""));
    else res.sendStatus(403);
  });
  app.post("/api/whatsapp", express.raw({ type: "*/*", limit: "1mb" }), (req, res) => {
    if (!whatsappReady() || !validSignature(req.body, req.get("x-hub-signature-256"), ENV.waAppSecret)) return void res.sendStatus(403);
    let body: any;
    try { body = JSON.parse(req.body.toString("utf8")); } catch { return void res.sendStatus(400); }
    res.sendStatus(200); // Meta بتعيد الإرسال لو الرد اتأخر، فبنرد الأول وبعدين نعالج.
    for (const entry of body.entry ?? []) for (const change of entry.changes ?? []) {
      if (change.value?.metadata?.phone_number_id !== ENV.waPhoneId) continue;
      for (const m of change.value.messages ?? []) receive(m).catch(e => console.error("[whatsapp]", e?.message ?? e));
    }
  });
}

/** إشعارات الحصص (حجز/تأجيل) لواتساب المربوط. جوه 24 ساعة نص عادي، وبعدها قالب معتمد من Meta. */
export async function pushLessonNotifications(deliver: (to: string, body: string, insideWindow: boolean) => Promise<void> = deliverNotification) {
  const db = (await getDb())!;
  const rows = await db.select({ id: notifications.id, title: notifications.title, body: notifications.body, to: users.whatsapp })
    .from(notifications).innerJoin(users, eq(users.id, notifications.recipientId))
    .where(and(eq(notifications.type, "lesson"), eq(notifications.whatsappHandled, false), isNotNull(users.whatsapp), gte(notifications.createdAt, new Date(Date.now() - 6 * 3_600_000))))
    .orderBy(asc(notifications.id)).limit(50);
  for (const n of rows) {
    // بنحجز الإشعار قبل الإرسال: الأسوأ إنه ما يتبعتش مرة، مش إنه يتبعت مرتين.
    const [claim] = await db.update(notifications).set({ whatsappHandled: true }).where(and(eq(notifications.id, n.id), eq(notifications.whatsappHandled, false)));
    if (!claim.affectedRows) continue;
    const [thread] = await db.select({ at: assistantThreads.lastInboundAt }).from(assistantThreads).where(and(eq(assistantThreads.channel, "whatsapp"), eq(assistantThreads.contact, n.to!)));
    const inside = !!thread && +thread.at > Date.now() - 23.5 * 3_600_000;
    await deliver(n.to!, n.body, inside).catch(e => console.error("[whatsapp] إشعار", n.id, e?.message ?? e));
  }
}

async function deliverNotification(to: string, body: string, insideWindow: boolean) {
  if (insideWindow) return sendText(to, body);
  if (!ENV.waTemplate) return;
  await send(to, { type: "template", template: { name: ENV.waTemplate, language: { code: "ar" }, components: [{ type: "body", parameters: [{ type: "text", text: body }] }] } });
}
