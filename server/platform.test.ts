/** اختبارات على قاعدة بيانات حقيقية وخادم LiveKit حقيقي (لو متاح). محتاجة TEST_DATABASE_URL. */
import { eq } from "drizzle-orm";
import { TokenVerifier, RoomServiceClient } from "livekit-server-sdk";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { cairoParts } from "../shared/time";

const url = process.env.TEST_DATABASE_URL;
const lk = process.env.TEST_LIVEKIT_URL;

describe.skipIf(!url)("المنصة على قاعدة بيانات حقيقية", async () => {
  if (!url) return;
  if (!/test/.test(new URL(url).pathname)) throw new Error("قاعدة الاختبار لازم يكون في اسمها test");
  process.env.DATABASE_URL = url;
  process.env.JWT_SECRET = "x".repeat(40);
  process.env.LIVEKIT_URL = lk ?? ""; process.env.LIVEKIT_API_KEY = "devkey"; process.env.LIVEKIT_API_SECRET = "secret";
  const { appRouter } = await import("./routers");
  const { getDb } = await import("./db");
  const s = await import("../drizzle/schema");
  const { userFromSession } = await import("./auth");
  const lessons = await import("./lessons");
  const { joinRoom, seatFor, roomName } = await import("./rooms");
  const db = (await getDb())!;

  let ipSeq = 0;
  const cookies = { session: "", cleared: "" };
  const caller = (user: any = null) => {
    const ctx: any = { user, req: { headers: {}, ip: `10.0.0.${ipSeq++}` }, res: { cookie: (_: string, v: string) => (cookies.session = v), clearCookie: (name: string) => (cookies.cleared = name) } };
    return appRouter.createCaller(ctx);
  };
  const row = async (id: number) => (await db.select().from(s.users).where(eq(s.users.id, id)))[0];
  let seq = 0;
  async function person(role: any, over: any = {}) {
    const n = ++seq;
    const [r] = await db.insert(s.users).values({ login: `u${n}`, passwordHash: "x:00", name: `شخص ${n}`, gender: "male", role, birthDate: role === "student" ? "1990-01-01" : null, ...over });
    return row(r.insertId);
  }
  async function teacher(over: any = {}, profile: any = {}, everyDay = true) {
    const t = await person("teacher", over);
    await db.insert(s.teacherProfiles).values({ teacherId: t.id, credentials: "إجازة", approvedAt: new Date(), ...profile });
    if (everyDay) await lessons.setAvailability(t.id, [0, 1, 2, 3, 4, 5, 6].map(weekday => ({ weekday, startMinute: 600, endMinute: 720 })));
    return t;
  }
  async function child(guardian: any, over: any = {}) {
    const c = await person("student", { birthDate: `${new Date().getUTCFullYear() - 10}-01-01`, ...over });
    await db.insert(s.guardianStudentLinks).values({ guardianId: guardian.id, studentId: c.id });
    return c;
  }
  const firstSlot = async (actor: any, id = actor.id, i = 0) => (await lessons.listOpenSlots(actor, id)).slots[i];
  const notes = (id: number) => db.select().from(s.notifications).where(eq(s.notifications.recipientId, id));

  beforeEach(async () => {
    for (const t of [s.users, s.circles, s.enrollments, s.guardianStudentLinks, s.sessions, s.notifications, s.teacherProfiles, s.teacherAvailability, s.assistantThreads, s.assistantMessages, s.whatsappLinkCodes, s.tasks, s.pointsLedger, s.directMessages, s.pledges]) await db.delete(t);
  });

  describe("الحسابات", () => {
    const base = { name: "محمد أحمد", password: "password-1", gender: "male" as const, acceptPolicy: true as const };
    it("تسجيل ودخول، وتغيير كلمة السر يبطل الجلسات القديمة", async () => {
      const c = caller();
      await c.auth.register({ ...base, role: "guardian", email: "A@x.com" });
      const session = cookies.session;
      const user = await userFromSession(session);
      expect(user?.login).toBe("a@x.com");
      await expect(caller().auth.login({ login: "a@x.com", password: "wrong" })).rejects.toThrow("غير صحيحة");
      await caller().auth.login({ login: "a@X.com", password: "password-1" });
      await (await import("./auth")).setPassword(user!.id, "password-2");
      expect(await userFromSession(session)).toBeNull();
      await expect(caller().auth.register({ ...base, role: "guardian", email: "a@x.com" })).rejects.toThrow("مسجل قبل كده");
    });
    it("القاصر ما يسجلش لوحده، ومفيش تسجيل كمدير", async () => {
      await expect(caller().auth.register({ ...base, role: "student", email: "k@x.com", birthDate: `${new Date().getUTCFullYear() - 10}-01-01` })).rejects.toThrow("ولي أمره");
      await expect(caller().auth.register({ ...base, role: "admin" as any, email: "k@x.com" })).rejects.toThrow();
    });
    it("المعلم ما يشتغلش قبل موافقة الإدارة، والإيقاف يقفل جلسته", async () => {
      const c = caller();
      await c.auth.register({ ...base, role: "teacher", email: "t@x.com", credentials: "إجازة برواية حفص عن عاصم" });
      const session = cookies.session;
      let t = await userFromSession(session);
      await expect(caller(t).availability.get()).rejects.toThrow("تحت المراجعة");
      const admin = caller(await person("admin"));
      await admin.admin.decideTeacher({ teacherId: t!.id, approve: true, maxStudents: 5 });
      t = await userFromSession(session);
      await expect(caller(t).availability.get()).resolves.toEqual([]);
      await admin.admin.setSuspended({ userId: t!.id, suspended: true });
      expect(await userFromSession(session)).toBeNull();
    });
  });

  describe("التوزيع والحجز", () => {
    it("الطالبة لمعلمة بس والطالب لمعلم بس", async () => {
      await teacher();
      const girl = await person("student", { gender: "female" });
      expect((await lessons.listOpenSlots(girl, girl.id)).slots).toHaveLength(0);
      const f = await teacher({ gender: "female" });
      const booked = await lessons.bookLesson(girl, girl.id, await firstSlot(girl));
      expect(booked.teacherName).toBe(f.name);
      await db.delete(s.sessions);
      const boy = await person("student");
      expect((await lessons.bookLesson(boy, boy.id, await firstSlot(boy))).teacherName).not.toBe(f.name);
    });
    it("الطفل ما يروحش لمعلم مش بيدرّس أطفال ولا لمعلم مش معتمد", async () => {
      await teacher({}, { teachesChildren: false });
      await teacher({}, { approvedAt: null });
      const g = await person("guardian"); const c = await child(g);
      expect((await lessons.listOpenSlots(g, c.id)).slots).toHaveLength(0);
    });
    it("يختار الأقل طلاباً، ويحترم الحد الأقصى، ويثبت على نفس المعلم", async () => {
      const a = await teacher({}, { maxStudents: 1 }); const b = await teacher({}, { maxStudents: 1 });
      const [x, y, z] = [await person("student"), await person("student"), await person("student")];
      const r1 = await lessons.bookLesson(x, x.id, await firstSlot(x));
      const r2 = await lessons.bookLesson(y, y.id, await firstSlot(y));
      expect(new Set([r1.teacherName, r2.teacherName])).toEqual(new Set([a.name, b.name]));
      expect((await lessons.listOpenSlots(z, z.id)).slots).toHaveLength(0);
      expect((await lessons.bookLesson(x, x.id, await firstSlot(x))).teacherName).toBe(r1.teacherName);
    });
    it("نفس الميعاد في نفس اللحظة: واحد بس ياخده", async () => {
      await teacher();
      const students = await Promise.all([1, 2, 3, 4, 5].map(() => person("student")));
      const at = await firstSlot(students[0]);
      const results = await Promise.allSettled(students.map(u => lessons.bookLesson(u, u.id, at)));
      expect(results.filter(r => r.status === "fulfilled")).toHaveLength(1);
    });
    it("طلبين مع بعض لنفس الطالب ما يعملوش معلمين مختلفين", async () => {
      await teacher(); await teacher();
      const u = await person("student");
      const slots = (await lessons.listOpenSlots(u, u.id)).slots;
      await Promise.allSettled([lessons.bookLesson(u, u.id, slots[0]), lessons.bookLesson(u, u.id, slots[1])]);
      expect(await db.select().from(s.circles)).toHaveLength(1);
    });
    it("يرفض ميعاد مش موجود، والحصة الرابعة، والحجز لطالب مش تبعك", async () => {
      await teacher();
      const u = await person("student");
      await expect(lessons.bookLesson(u, u.id, new Date(Date.now() + 86_400_000))).rejects.toThrow("مبقاش متاح");
      for (let i = 0; i < 3; i++) await lessons.bookLesson(u, u.id, await firstSlot(u));
      await expect(firstSlot(u).then(at => lessons.bookLesson(u, u.id, at))).rejects.toThrow("أقصى عدد");
      const stranger = await person("guardian");
      await expect(lessons.listOpenSlots(stranger, u.id)).rejects.toThrow("صلاحية");
      const other = await person("student");
      await expect(lessons.bookLesson(other, u.id, new Date())).rejects.toThrow("صلاحية");
    });
  });

  describe("الاعتذار", () => {
    it("اعتذار المعلم يبلغ الطالب وولي أمره، وما يعرضش الميعاد تاني، والسبب يفضل للإدارة", async () => {
      const t = await teacher(); const g = await person("guardian"); const c = await child(g);
      const at = await firstSlot(g, c.id);
      const { id } = await lessons.bookLesson(g, c.id, at);
      await lessons.cancelLesson(t, id, "ظرف صحي");
      for (const u of [g, c]) expect((await notes(u.id)).some(n => n.body.includes("لظروف قهرية"))).toBe(true);
      expect((await lessons.listOpenSlots(g, c.id)).slots.map(Number)).not.toContain(+at);
      expect((await lessons.listLessons(g))[0]).toMatchObject({ status: "cancelled", cancelReason: null });
      expect((await lessons.listLessons(t))[0].cancelReason).toBe("ظرف صحي");
      await expect(lessons.cancelLesson(t, id)).rejects.toThrow("اتلغت");
    });
    it("اعتذار الطالب يرجع الميعاد متاح ويبلغ المعلم، والغريب مرفوض", async () => {
      const t = await teacher(); const u = await person("student"); const x = await person("student");
      const at = await firstSlot(u);
      const { id } = await lessons.bookLesson(u, u.id, at);
      await expect(lessons.cancelLesson(x, id)).rejects.toThrow("صلاحية");
      await expect(lessons.cancelLesson(await teacher(), id)).rejects.toThrow("صلاحية");
      await lessons.cancelLesson(u, id);
      expect((await lessons.listOpenSlots(u, u.id)).slots.map(Number)).toContain(+at);
      expect((await notes(t.id)).some(n => n.title === "الطالب اعتذر")).toBe(true);
    });
    it("رسالة التأجيل بتقول النهاردة لو الحصة النهاردة بس", () => {
      const now = new Date("2026-12-30T08:00:00Z");
      expect(lessons.postponedMessage(new Date("2026-12-30T15:00:00Z"), now)).toMatch(/^حصة النهاردة اتأجلت لظروف قهرية/);
      expect(lessons.postponedMessage(new Date("2027-01-02T15:00:00Z"), now)).not.toContain("النهاردة");
    });
  });

  describe("الغرف", () => {
    async function scene() {
      const t = await teacher(); const g = await person("guardian"); const c = await child(g);
      const { id, startsAt } = await lessons.bookLesson(g, c.id, await firstSlot(g, c.id));
      return { t, g, c, id, startsAt };
    }
    it("مفيش مكان غير للمعلم والطالب وولي أمر القاصر، حتى الإدارة", async () => {
      const { t, g, c, id, startsAt } = await scene();
      expect((await seatFor(t, id, startsAt)).seat).toBe("teacher");
      expect((await seatFor(c, id, startsAt)).seat).toBe("student");
      expect((await seatFor(g, id, startsAt)).seat).toBe("observer");
      for (const u of [await person("admin"), await person("guardian"), await person("student"), await teacher()])
        await expect(seatFor(u, id, startsAt)).rejects.toThrow("خاصة");
      await db.update(s.users).set({ birthDate: "1990-01-01" }).where(eq(s.users.id, c.id));
      await expect(seatFor(g, id, startsAt)).rejects.toThrow("خاصة");
    });
    it("الغرفة بتفتح وتقفل في وقتها، والملغية مقفولة", async () => {
      const { t, id, startsAt } = await scene();
      const at = (m: number) => new Date(+startsAt + m * 60_000);
      await expect(seatFor(t, id, at(-11))).rejects.toThrow("بتفتح");
      await expect(seatFor(t, id, at(41))).rejects.toThrow("انتهى");
      await seatFor(t, id, at(39));
      await lessons.cancelLesson(t, id);
      await expect(seatFor(t, id, startsAt)).rejects.toThrow("اتلغت");
    });
    it.skipIf(!lk)("تصريح LiveKit للغرفة دي بس، والمتابع مخفي وصامت، والطالب ما بيوصلوش أي إشارة", async () => {
      const { t, g, c, id, startsAt } = await scene();
      const [tj, cj, gj] = [await joinRoom(t, id, startsAt), await joinRoom(c, id, startsAt), await joinRoom(g, id, startsAt)];
      const claims = async (x: any) => (await new TokenVerifier("devkey", "secret").verify(x.token)).video!;
      for (const j of [tj, cj, gj]) expect((await claims(j)).room).toBe(roomName(id));
      expect(await claims(gj)).toMatchObject({ hidden: true, canPublish: false, canPublishData: false });
      expect(await claims(cj)).toMatchObject({ hidden: false, canPublish: true });
      expect(tj.guardianMayWatch).toBe(true);
      expect(cj).not.toHaveProperty("guardianMayWatch");
      const svc = new RoomServiceClient(lk!.replace("ws", "http"), "devkey", "secret");
      expect(await svc.listRooms([roomName(id)])).toHaveLength(1);
      expect(await lessons.finishEndedLessons(new Date(+startsAt + 3_600_000))).toEqual([id]);
      await (await import("./rooms")).closeRoom(id);
      expect(await svc.listRooms([roomName(id)])).toHaveLength(0);
      expect((await lessons.listLessons(t))[0].status).toBe("completed");
    });
  });

  describe("المساعد", () => {
    const chat = async (user: any, text: string) => (await import("./assistant")).handleMessage({ channel: "app", contact: String(user.id), user, text });
    it("ولي أمر يحجز لابنه بالمحادثة، والمعلم يعتذر، والطالب يتبلغ", async () => {
      const t = await teacher(); const g = await person("guardian"); const c1 = await child(g); await child(g);
      expect(await chat(g, "السلام عليكم")).toContain("احجز حصة");
      expect(await chat(g, "عايز أحجز حصة لابني")).toContain("لمين");
      expect(await chat(g, "١")).toContain("المواعيد الفاضية");
      expect(await chat(g, "99")).toContain("اختار رقم");
      expect(await chat(g, "2")).toContain(t.name);
      expect(await db.select().from(s.sessions)).toMatchObject([{ studentId: c1.id, status: "scheduled" }]);
      expect(await chat(t, "مش هقدر أحضر النهاردة")).toContain("أنهي حصة");
      expect(await chat(t, "1")).toContain("بلّغنا الطالب");
      expect((await notes(c1.id)).some(n => n.body.includes("لظروف قهرية"))).toBe(true);
    });
    it("الخطر والفتوى للإدارة، والمساعد يسكت لحد ما الإدارة تقفل", async () => {
      const admin = await person("admin"); const u = await person("student"); const f = await person("student");
      expect(await chat(u, "في حد بيضربني")).toContain("16000");
      expect((await notes(admin.id))[0].title).toContain("عاجل");
      expect(await chat(u, "احجز")).toBeNull();
      const inbox = await caller(admin).assistant.inbox();
      expect(inbox[0]).toMatchObject({ urgent: true, name: u.name });
      await caller(admin).assistant.reply({ threadId: inbox[0].id, body: "معاك", close: true });
      expect(await chat(u, "مرحبا")).toContain("احجز حصة");
      expect(await chat(f, "ما حكم القراءة من الموبايل؟")).toContain("أهل العلم");
      await expect(caller(u).assistant.inbox()).rejects.toThrow("الصلاحية");
    });
    it("واتساب: ربط بكود لمرة واحدة، وتوقيع صحيح، وإشعار واحد بس", async () => {
      const wa = await import("./whatsapp");
      const { createHmac } = await import("node:crypto");
      const raw = Buffer.from("{}"); const sig = "sha256=" + createHmac("sha256", "k").update(raw).digest("hex");
      expect(wa.validSignature(raw, sig, "k")).toBe(true);
      expect(wa.validSignature(Buffer.from("{ }"), sig, "k")).toBe(false);
      expect(wa.validSignature(raw, undefined, "k")).toBe(false);
      const t = await teacher(); const u = await person("student");
      const { code } = await wa.createLinkCode(u);
      expect(await wa.tryLink("2010", "00000000")).toContain("غلط");
      expect(await wa.tryLink("2010", `ربط ${code}`)).toContain("تم ربط");
      expect(await wa.tryLink("2011", code)).toContain("غلط");
      const { id } = await lessons.bookLesson(u, u.id, await firstSlot(u));
      await lessons.cancelLesson(t, id);
      const sent: any[] = [];
      const deliver = async (...a: any[]) => void sent.push(a);
      await Promise.all([wa.pushLessonNotifications(deliver), wa.pushLessonNotifications(deliver)]);
      expect(sent).toHaveLength(2);
      expect(sent.some(x => x[0] === "2010" && x[1].includes("لظروف قهرية") && x[2] === false)).toBe(true);
    });
    it("رسالة واتساب المكررة ما تتعالجش مرتين", async () => {
      const { handleMessage } = await import("./assistant");
      const m = { channel: "whatsapp" as const, contact: "2012", user: null, text: "احجز", externalId: "wamid.1" };
      expect(await handleMessage(m)).toContain("اربط واتساب");
      expect(await handleMessage(m)).toBeNull();
    });
  });

  it("إيقاف معلم يلغي حصصه ويبلغ الطالب، والحجز الجاي يروح لمعلم تاني", async () => {
    const admin = await person("admin"); const t1 = await teacher(); const u = await person("student");
    await lessons.bookLesson(u, u.id, await firstSlot(u));
    const t2 = await teacher();
    expect((await lessons.listOpenSlots(u, u.id)).teacherName).toBe(t1.name);
    await caller(admin).admin.setSuspended({ userId: t1.id, suspended: true });
    expect((await notes(u.id)).some(n => n.title === "الحصة اتأجلت")).toBe(true);
    expect((await lessons.bookLesson(u, u.id, await firstSlot(u))).teacherName).toBe(t2.name);
    await caller(admin).admin.changeTeacher({ studentId: u.id });
    expect((await lessons.listOpenSlots(u, u.id)).slots).toHaveLength(0);
  });

  it("مفيش رسايل مباشرة بين معلم وطالب قاصر، والمهمة نقاطها مرة واحدة", async () => {
    const t = await teacher(); const g = await person("guardian"); const c = await child(g);
    await lessons.bookLesson(g, c.id, await firstSlot(g, c.id));
    const ids = async (u: any) => (await caller(u).platform.messages.recipients()).map(r => r.id);
    expect(await ids(t)).toEqual([g.id]);
    expect(await ids(c)).toEqual([g.id]);
    expect((await ids(g)).sort()).toEqual([c.id, t.id].sort());
    await expect(caller(t).platform.messages.send({ recipientId: c.id, body: "x" })).rejects.toThrow("المصرح");
    await caller(t).platform.messages.send({ recipientId: g.id, body: "السلام عليكم" });
    expect(await caller(g).platform.messages.list()).toMatchObject([{ body: "السلام عليكم", senderName: t.name }]);
    expect((await notes(g.id)).some(n => n.type === "message")).toBe(true);
    const [r] = await caller(t).lessons.roster();
    const task = await caller(t).platform.tasks.create({ circleId: r.circleId, studentId: c.id, title: "مراجعة", taskType: "revision", pointsAvailable: 10 });
    await caller(t).platform.completeTask({ taskId: task.id }); await caller(t).platform.completeTask({ taskId: task.id });
    expect(await caller(c).platform.points.list()).toMatchObject([{ points: 10 }]);
  });

  it("الكفالة مقفولة لحد ما الإدارة تفتحها بعد الترخيص", async () => {
    const u = await person("student");
    await expect(caller(u).sponsorship.pledge({ kind: "student", donorType: "individual", name: "متبرع", phone: "01000000000" })).rejects.toThrow("ما اتفتحش");
    await expect(caller(u).sponsorship.list()).rejects.toThrow("الصلاحية");
  });

  it("الطالب القاصر يشوف تنبيه المتابعة مرة واحدة قبل أول غرفة", async () => {
    const g = await person("guardian"); const c = await child(g); const adult = await person("student");
    expect((await caller(adult).auth.me())?.watchNotice).toBe(false);
    expect((await caller(c).auth.me())?.watchNotice).toBe(true);
    await expect(caller(c).lessons.join({ lessonId: 1 })).rejects.toThrow("التنبيه");
    await caller(c).auth.ackWatchNotice();
    const after = await row(c.id);
    expect((await caller(after).auth.me())?.watchNotice).toBe(false);
    await expect(caller(after).lessons.join({ lessonId: 1 })).rejects.toThrow("خاصة");
  });

  it("تسجيل الخروج يمسح الكوكي", async () => {
    const u = await person("student"); await caller(u).auth.logout();
    expect(cookies.cleared).toBe("eltamkeen_session");
  });

  it("المعلم ما يسجلش حضور أو حفظ لطالب مش في حلقته", async () => {
    const t = await teacher(); const u = await person("student"); const x = await person("student");
    const { id } = await lessons.bookLesson(u, u.id, await firstSlot(u));
    const [l] = await db.select().from(s.sessions);
    const c = caller(t);
    await c.platform.attendance.record({ sessionId: id, studentId: u.id, status: "present" });
    await expect(c.platform.attendance.record({ sessionId: id, studentId: x.id, status: "present" })).rejects.toThrow("غير مسجل");
    await c.platform.progress.record({ circleId: l.circleId, studentId: u.id, memorizationTo: "الملك" });
    await expect(c.platform.progress.record({ circleId: l.circleId, studentId: x.id })).rejects.toThrow("غير مسجل");
  });

  it("المواعيد المتداخلة مرفوضة، والتوقيت بتوقيت القاهرة صيف وشتا", async () => {
    await expect(lessons.setAvailability(1, [{ weekday: 1, startMinute: 600, endMinute: 720 }, { weekday: 1, startMinute: 660, endMinute: 780 }])).rejects.toThrow("متداخلين");
    for (const from of ["2026-07-01T00:00:00Z", "2026-12-01T00:00:00Z"]) {
      const slots = lessons.expandSlots([{ weekday: 3, startMinute: 600, endMinute: 660 }], new Date(from), 7);
      expect(slots.length).toBeGreaterThan(0);
      for (const at of slots) expect([600, 630]).toContain(cairoParts(at).minutes);
    }
  });
});
