/**
 * المساعد: بيرد ويوزع ويحجز ويعتذر.
 * القواعد (rules) شغالة مجاناً دايماً. لو ANTHROPIC_API_KEY موجود، الذكاء الاصطناعي بيفهم الكلام الحر،
 * ولو وقع أو خلص حد اليوم بنرجع للقواعد. في الحالتين الحجز نفسه بيمر على lessons.ts بصلاحيات صاحب الرسالة.
 */
import { and, count, desc, eq, gte } from "drizzle-orm";
import { assistantMessages, assistantThreads, notifications, users, type User } from "../drizzle/schema";
import { listStudentsForUser } from "./atharDb";
import { ENV } from "./_core/env";
import { getDb } from "./db";
import { UserError } from "./errors";
import { askModel } from "./assistantModel";
import { bookLesson, cancelLesson, formatWhen, listLessons, listOpenSlots } from "./lessons";
import { isDuplicate, throttle } from "./auth";

export type Inbound = { channel: "app" | "whatsapp"; contact: string; user: User | null; text: string; externalId?: string };
type State =
  | { step: "student"; options: number[] }
  | { step: "slot"; studentId: number; options: number[] }
  | { step: "cancel"; options: number[] }
  | null;

const DAILY_MODEL_MESSAGES = 40;

export const normalize = (text: string) =>
  text.replace(/[\u064B-\u0652\u0640]/g, "").replace(/[أإآ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه")
    .replace(/[٠-٩]/g, d => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).toLowerCase().trim();

// بداية الكلمة بعد سوابق شائعة، عشان "حكم" ما تمسكش في نص كلمة تانية.
const has = (text: string, words: string[]) =>
  words.some(w => new RegExp(`(^|[^\\u0600-\\u06FFa-z])(و|ف|ب|ل|ال|وال|بال|لل|ه|ح|ي|ا|ن|ت|عايز ا)?${w}`).test(text));

const DANGER = ["انتحر", "انتحار", "اموت نفسي", "اقتل نفسي", "هموت نفسي", "ااذي نفسي", "تحرش", "اتحرش", "بيضرب", "ضربني", "لمسني", "بيلمس", "بيهدد", "صور عريانه", "صوره من جسم", "خايف من الشيخ", "خايفه من", "اغتصب"];
const FATWA = ["فتوي", "ما حكم", "حكم ال", "ايه حكم", "حلال", "حرام", "يجوز"];
const HUMAN = ["موظف", "مشرف", "شكوي", "اشتكي", "اداره", "بني ادم", "شخص حقيقي", "اكلم حد"];
const CANCEL = ["الغي", "الغاء", "الغ ", "كنسل", "عتذر", "اعتذار", "اجل", "تاجيل", "مش هقدر", "مش هعرف"];
const MINE = ["حصصي", "مواعيدي", "حصتي", "امتي", "جدولي"];
const BOOK = ["احجز", "حجز", "ميعاد", "موعد", "حصه"];
const JOIN = ["سجل", "تسجيل", "اشترك", "اشتراك", "انضم"];
const MONEY = ["كام", "بكام", "سعر", "مجان", "فلوس", "تبرع", "كفاله", "اكفل"];

export async function handleMessage(input: Inbound): Promise<string | null> {
  const text = input.text.trim().slice(0, 1500);
  if (!text) return null;
  throttle(`assistant:${input.channel}:${input.contact}`, 20, 60_000);
  const db = (await getDb())!;
  await db.insert(assistantThreads).values({ channel: input.channel, contact: input.contact }).onDuplicateKeyUpdate({ set: { lastInboundAt: new Date() } });
  const [thread] = await db.select().from(assistantThreads).where(and(eq(assistantThreads.channel, input.channel), eq(assistantThreads.contact, input.contact)));
  try {
    await db.insert(assistantMessages).values({ threadId: thread.id, author: "person", body: text, externalId: input.externalId });
  } catch (error) {
    if (isDuplicate(error)) return null;
    throw error;
  }

  const clean = normalize(text);
  let reply: string, state: State = null;
  if (has(clean, DANGER)) {
    await escalate(thread.id, input, true);
    reply = "سلامتك أهم حاجة، وشكراً إنك قلت. بلّغنا الإدارة حالاً عشان حد يتواصل معاك. لو فيه خطر دلوقتي كلم الطوارئ، أو خط نجدة الطفل في مصر 16000، وقول لحد كبير بتثق فيه.";
  } else if (thread.needsHuman) {
    return null;
  } else {
    const current = thread.state ? (JSON.parse(thread.state) as State) : null;
    const viaModel = await tryModel(thread.id, input);
    if (viaModel !== null) reply = viaModel;
    else ({ reply, state } = await byRules(thread.id, input, clean, current));
  }
  await db.update(assistantThreads).set({ state: state ? JSON.stringify(state) : null }).where(eq(assistantThreads.id, thread.id));
  await db.insert(assistantMessages).values({ threadId: thread.id, author: "assistant", body: reply });
  return reply;
}

async function tryModel(threadId: number, input: Inbound) {
  if (!ENV.aiKey) return null;
  const db = (await getDb())!;
  const [{ n }] = await db.select({ n: count() }).from(assistantMessages)
    .where(and(eq(assistantMessages.threadId, threadId), eq(assistantMessages.author, "person"), gte(assistantMessages.createdAt, new Date(Date.now() - 86_400_000))));
  if (n > DAILY_MODEL_MESSAGES) return null;
  const history = await db.select().from(assistantMessages).where(eq(assistantMessages.threadId, threadId)).orderBy(desc(assistantMessages.id)).limit(20);
  try {
    return await askModel(history.reverse(), input.user, () => escalate(threadId, input, false));
  } catch (error) {
    console.error("[assistant] النموذج مردش، بنكمل بالقواعد:", error instanceof Error ? error.message : error);
    return null;
  }
}

export async function escalate(threadId: number, input: Pick<Inbound, "user" | "contact">, urgent: boolean) {
  const db = (await getDb())!;
  await db.update(assistantThreads).set({ needsHuman: true, ...(urgent ? { urgent: true } : {}) }).where(eq(assistantThreads.id, threadId));
  const admins = await db.select({ id: users.id }).from(users).where(and(eq(users.role, "admin"), eq(users.accountStatus, "active")));
  if (admins.length)
    await db.insert(notifications).values(admins.map(a => ({
      recipientId: a.id, type: "message" as const, href: "/inbox",
      title: urgent ? "عاجل: رسالة محتاجة تدخل حالاً" : "محادثة محتاجة رد من الإدارة",
      body: `${input.user?.name ?? input.contact} مستني رد.`,
    })));
}

const MENU = "أهلاً بيك في أكاديمية التمكين. اكتب رقم أو قولّي عايز إيه:\n1. احجز حصة\n2. حصصي الجاية\n3. اعتذر عن حصة\n4. أكلم الإدارة";
const numbered = (items: string[]) => items.map((s, i) => `${i + 1}. ${s}`).join("\n");
const say = (reply: string, state: State = null) => ({ reply, state });

async function byRules(threadId: number, input: Inbound, clean: string, state: State): Promise<{ reply: string; state: State }> {
  const { user } = input;
  const choice = /^\d{1,2}$/.test(clean) ? Number(clean) : null;
  try {
    if (state && choice !== null && user) {
      const picked = state.options[choice - 1];
      if (picked === undefined) return say(`اختار رقم من 1 لـ${state.options.length}.`, state);
      if (state.step === "student") return await offerSlots(user, picked);
      if (state.step === "slot") {
        const b = await bookLesson(user, state.studentId, new Date(picked));
        return say(`تمام، اتحجزت حصة مع ${b.teacherName} ${formatWhen(b.startsAt)}. ادخل الغرفة من صفحة الحصص، وبتفتح قبل الميعاد بـ10 دقايق.`);
      }
      await cancelLesson(user, picked);
      return say(user.role === "teacher" ? "تم الاعتذار، وبلّغنا الطالب إن الحصة اتأجلت لظروف قهرية." : "تم إلغاء الحصة. لو عايز ميعاد تاني اكتب: احجز.");
    }
    if (has(clean, FATWA)) {
      await escalate(threadId, input, false);
      return say("الأسئلة الشرعية بيرد عليها أهل العلم مش المساعد. حولت سؤالك للإدارة وهيوصلك رد منهم.");
    }
    if (has(clean, HUMAN) || choice === 4) {
      await escalate(threadId, input, false);
      return say("حولتك للإدارة، وهيردوا عليك هنا في أقرب وقت.");
    }
    const wantsLessons = has(clean, CANCEL) || has(clean, MINE) || has(clean, BOOK) || (choice !== null && choice <= 3);
    if (!user) {
      if (has(clean, MONEY)) return say(MONEY_REPLY);
      return say(input.channel === "whatsapp"
        ? "أهلاً بيك في أكاديمية التمكين لتحفيظ القرآن. عشان أحجزلك محتاج أعرف حسابك: ادخل على المنصة، ومن صفحة المساعد دوس \"اربط واتساب\" وابعتلي الكود هنا. لو معندكش حساب سجل من المنصة الأول. ولو عايز تكلم الإدارة اكتب: الإدارة."
        : "سجل دخولك الأول.");
    }
    if (user.accountStatus !== "active") return say("حسابك لسه تحت مراجعة الإدارة. هيوصلك إشعار أول ما يتفعل.");
    if (has(clean, CANCEL) || choice === 3) return await offerCancel(user);
    if (has(clean, MINE) || choice === 2) {
      const next = await upcoming(user);
      return say(next.length ? `حصصك الجاية:\n${numbered(next.map(l => describe(l, user)))}` : "مفيش حصص جاية.");
    }
    if (has(clean, MONEY)) return say(MONEY_REPLY);
    if (wantsLessons) return await startBooking(user);
    if (has(clean, JOIN)) return say(user.role === "guardian" ? "تقدر تضيف ابنك أو بنتك من صفحة \"الأبناء\"، وبعدها اكتب: احجز." : "حسابك مسجل فعلاً. اكتب: احجز.");
    return say(MENU);
  } catch (error) {
    if (error instanceof UserError) return say(error.message);
    throw error;
  }
}

const MONEY_REPLY = "التعليم في الأكاديمية من غير مقابل على الطالب. باب التبرعات والكفالة لسه ما اتفتحش، وهنعلن عنه لما التراخيص تخلص.";

const upcoming = async (user: User) => (await listLessons(user)).filter(l => l.status === "scheduled" && l.startsAt > new Date()).slice(0, 9);
const describe = (l: { startsAt: Date; studentName: string; teacherName: string }, user: User) =>
  `${user.role === "teacher" ? l.studentName : user.role === "student" ? l.teacherName : `${l.studentName} مع ${l.teacherName}`}، ${formatWhen(l.startsAt)}`;

async function startBooking(user: User) {
  if (user.role === "student") return offerSlots(user, user.id);
  if (user.role !== "guardian") return say("الحجز للطلاب وأولياء الأمور. تقدر تشوف حصصك لو كتبت: حصصي.");
  const children = await listStudentsForUser(user);
  if (!children.length) return say("ضيف ابنك أو بنتك الأول من صفحة \"الأبناء\" على المنصة، وبعدها ارجعلي.");
  if (children.length === 1) return offerSlots(user, children[0].id);
  return say(`الحصة لمين؟\n${numbered(children.map(c => c.name))}`, { step: "student", options: children.map(c => c.id) });
}

async function offerSlots(user: User, studentId: number) {
  const { slots, teacherName } = await listOpenSlots(user, studentId);
  if (!slots.length) return say("مفيش مواعيد فاضية دلوقتي. جرب تاني بعدين، أو اكتب: الإدارة.");
  // أقرب ميعادين في كل يوم، عشان الاختيارات تبقى متنوعة.
  const perDay = new Map<string, number>();
  const offered = slots.filter(at => {
    const day = at.toISOString().slice(0, 10), n = perDay.get(day) ?? 0;
    perDay.set(day, n + 1);
    return n < 2;
  }).slice(0, 8);
  return say(`المواعيد الفاضية${teacherName ? ` مع ${teacherName}` : ""}. اكتب رقم الميعاد:\n${numbered(offered.map(formatWhen))}`, { step: "slot", studentId, options: offered.map(Number) });
}

async function offerCancel(user: User) {
  const next = await upcoming(user);
  if (!next.length) return say("مفيش حصص جاية تعتذر عنها.");
  return say(`تعتذر عن أنهي حصة؟ اكتب رقمها:\n${numbered(next.map(l => describe(l, user)))}`, { step: "cancel", options: next.map(l => l.id) });
}

/* ---------- صندوق الإدارة ---------- */

export async function listInbox() {
  const db = (await getDb())!;
  const threads = await db.select().from(assistantThreads).where(eq(assistantThreads.needsHuman, true)).orderBy(desc(assistantThreads.urgent), assistantThreads.lastInboundAt).limit(50);
  return Promise.all(threads.map(async t => {
    const [who] = await db.select({ name: users.name, role: users.role }).from(users).where(t.channel === "app" ? eq(users.id, Number(t.contact)) : eq(users.whatsapp, t.contact)).limit(1);
    return { ...t, state: undefined, name: who?.name ?? t.contact, role: who?.role ?? null, messages: (await threadMessages(t.id)) };
  }));
}

export async function threadMessages(threadId: number) {
  const rows = await (await getDb())!.select({ id: assistantMessages.id, author: assistantMessages.author, body: assistantMessages.body, createdAt: assistantMessages.createdAt })
    .from(assistantMessages).where(eq(assistantMessages.threadId, threadId)).orderBy(desc(assistantMessages.id)).limit(40);
  return rows.reverse();
}

export async function myThread(user: User) {
  const [t] = await (await getDb())!.select().from(assistantThreads).where(and(eq(assistantThreads.channel, "app"), eq(assistantThreads.contact, String(user.id))));
  return { needsHuman: t?.needsHuman ?? false, messages: t ? await threadMessages(t.id) : [] };
}

/** رد الإدارة. close بيرجع المحادثة للمساعد. */
export async function staffReply(threadId: number, body: string | undefined, close: boolean, send: (to: string, text: string) => Promise<void>) {
  const db = (await getDb())!;
  const [thread] = await db.select().from(assistantThreads).where(eq(assistantThreads.id, threadId));
  if (!thread) throw new UserError("المحادثة مش موجودة.", "NOT_FOUND");
  if (body) {
    if (thread.channel === "whatsapp") await send(thread.contact, body);
    await db.insert(assistantMessages).values({ threadId, author: "staff", body });
    if (thread.channel === "app")
      await db.insert(notifications).values({ recipientId: Number(thread.contact), type: "message", title: "رد من الإدارة", body: "الإدارة ردت عليك في صفحة المساعد.", href: "/assistant" });
  }
  if (close) await db.update(assistantThreads).set({ needsHuman: false, urgent: false }).where(eq(assistantThreads.id, threadId));
}
