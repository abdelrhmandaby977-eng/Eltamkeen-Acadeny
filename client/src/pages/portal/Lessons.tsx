import { Empty, Field, Loading, Section } from "@/components/kit";
import { clock, day, isCairo, time } from "@/lib/format";
import { trpc } from "@/lib/trpc";
import type { AtharRole } from "@shared/athar";
import { ROOM_GRACE_MINUTES } from "@shared/const";
import type { inferRouterOutputs } from "@trpc/server";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Link } from "wouter";
import type { AppRouter } from "../../../../server/routers";

type Lesson = inferRouterOutputs<AppRouter>["lessons"]["list"][number];
const status: Record<Lesson["status"], [string, string]> = {
  scheduled: ["محجوزة", "bg-[#e4f0e6] text-leaf"], in_progress: ["شغالة دلوقتي", "bg-gold text-brand"], completed: ["تمت", "bg-[#eceade] text-soft"],
  cancelled: ["اتلغت", "bg-[#f9e6e3] text-[#a13d33]"], missed: ["محدش كمّلها", "bg-[#f9e6e3] text-[#a13d33]"],
};

export function LessonRow({ lesson, role }: { lesson: Lesson; role: AtharRole }) {
  const utils = trpc.useUtils();
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState("");
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 15_000); return () => clearInterval(t); }, []);
  const cancel = trpc.lessons.cancel.useMutation({ onSuccess: () => { utils.lessons.invalidate(); setAsking(false); toast.success(role === "teacher" || role === "admin" ? "اتلغت، وبلّغنا الطالب إنها اتأجلت لظروف قهرية." : "تم إلغاء الحصة."); } });
  const live = lesson.status === "scheduled" || lesson.status === "in_progress";
  const grace = ROOM_GRACE_MINUTES * 60_000;
  const open = live && now >= +lesson.startsAt - grace && now < +lesson.endsAt! + grace;
  const mayEnter = role === "teacher" || role === "student" || (role === "guardian" && lesson.studentIsMinor);
  const who = role === "teacher" ? lesson.studentName : role === "student" ? lesson.teacherName : `${lesson.studentName} مع ${lesson.teacherName}`;
  const [label, tone] = status[lesson.status];
  return (
    <li className="py-4 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <div className="min-w-48 flex-1"><p className="font-bold">{who}</p><p className="text-soft">{day(lesson.startsAt)}، {time(lesson.startsAt)}</p>{lesson.cancelReason && <p className="text-soft">السبب: {lesson.cancelReason}</p>}</div>
        <span className={`tag ${tone}`}>{label}</span>
        {open && mayEnter && <Link href={`/room/${lesson.id}`} className="btn-main">{role === "guardian" ? "تابع الحصة" : "ادخل الغرفة"}</Link>}
        {lesson.status === "scheduled" && now < +lesson.endsAt! && !asking && <button className="btn-line" onClick={() => setAsking(true)}>{role === "teacher" ? "اعتذر" : "إلغاء"}</button>}
      </div>
      {asking && (
        <form className="mt-3 space-y-3 rounded-xl bg-paper p-4" onSubmit={e => { e.preventDefault(); cancel.mutate({ lessonId: lesson.id, reason: reason || undefined }); }}>
          <Field label="السبب (اختياري)" hint={role === "teacher" ? "السبب للإدارة بس. الطالب بيوصله إن الحصة اتأجلت لظروف قهرية." : undefined}><input className="input bg-white" maxLength={300} value={reason} onChange={e => setReason(e.target.value)} /></Field>
          <div className="flex gap-2"><button disabled={cancel.isPending} className="btn-danger">أكد الإلغاء</button><button type="button" className="btn-line" onClick={() => setAsking(false)}>رجوع</button></div>
        </form>
      )}
    </li>
  );
}

export function Lessons({ role, id }: { role: AtharRole; id: number }) {
  const list = trpc.lessons.list.useQuery(undefined, { refetchInterval: 60_000 });
  const now = new Date();
  const next = list.data?.filter(l => ["scheduled", "in_progress"].includes(l.status) && l.endsAt! > now);
  const past = list.data?.filter(l => !next!.includes(l)).reverse().slice(0, 30);
  return <>
    {role === "student" && <Booking studentId={id} />}
    {role === "guardian" && <GuardianBooking />}
    <Section title="الجاية" note={isCairo ? undefined : "المواعيد بتوقيت جهازك."}>{!next ? <Loading /> : next.length ? <ul className="divide-y">{next.map(l => <LessonRow key={l.id} lesson={l} role={role} />)}</ul> : <Empty>مفيش حصص جاية.</Empty>}</Section>
    {!!past?.length && <Section title="اللي فاتت" note="آخر 30 يوم"><ul className="divide-y">{past.map(l => <LessonRow key={l.id} lesson={l} role={role} />)}</ul></Section>}
  </>;
}

function GuardianBooking() {
  const kids = trpc.family.children.useQuery().data;
  const [picked, setPicked] = useState(0);
  if (!kids) return <Loading />;
  if (!kids.length) return <Section title="احجز حصة"><Empty>ضيف ابنك أو بنتك الأول من <Link href="/portal/children" className="font-bold text-leaf underline">صفحة الأبناء</Link>.</Empty></Section>;
  const id = picked || kids[0].id;
  return <><Field label="الحصة لمين؟"><select className="input sm:max-w-xs" value={id} onChange={e => setPicked(Number(e.target.value))}>{kids.map(k => <option key={k.id} value={k.id}>{k.name}</option>)}</select></Field><Booking key={id} studentId={id} /></>;
}

function Booking({ studentId }: { studentId: number }) {
  const utils = trpc.useUtils();
  const slots = trpc.lessons.slots.useQuery({ studentId });
  const [picked, setPicked] = useState("");
  const [slot, setSlot] = useState<Date | null>(null);
  const book = trpc.lessons.book.useMutation({
    onSuccess: b => toast.success(`اتحجزت مع ${b.teacherName}، ${day(b.startsAt)} ${time(b.startsAt)}.`),
    onSettled: () => { setSlot(null); utils.lessons.invalidate(); utils.platform.notifications.invalidate(); },
  });
  const days = useMemo(() => {
    const m = new Map<string, Date[]>();
    slots.data?.slots.forEach(s => m.set(day(s), [...(m.get(day(s)) ?? []), s]));
    return m;
  }, [slots.data]);
  const current = days.has(picked) ? picked : days.keys().next().value;
  return (
    <Section title="احجز حصة" note={slots.data?.teacherName ? `مع ${slots.data.teacherName}` : "المنصة هتختارلك معلم مناسب متاح في الميعاد ده."}>
      {slots.isLoading ? <Loading /> : !current ? <Empty>مفيش مواعيد فاضية دلوقتي. جرب تاني بعدين أو كلم الإدارة من صفحة المساعد.</Empty> : <>
        <div className="flex gap-2 overflow-x-auto pb-2" role="group" aria-label="اليوم">{Array.from(days.keys()).map(d => <button key={d} aria-pressed={d === current} onClick={() => { setPicked(d); setSlot(null); }} className={`btn shrink-0 border ${d === current ? "border-brand bg-brand text-white" : "bg-white"}`}>{d}</button>)}</div>
        <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="الساعة">{days.get(current)!.map(s => <button key={+s} aria-pressed={+s === +(slot ?? 0)} onClick={() => setSlot(s)} className={`btn border ${+s === +(slot ?? 0) ? "border-[#d2a94f] bg-gold" : "bg-paper"}`}>{time(s)}</button>)}</div>
        <button disabled={!slot || book.isPending} className="btn-main mt-5" onClick={() => book.mutate({ studentId, startsAt: slot! })}>{slot ? `احجز ${day(slot)} ${time(slot)}` : "اختار الساعة"}</button>
      </>}
    </Section>
  );
}

const weekdays = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
type Window = { weekday: number; startMinute: number; endMinute: number };

export function Availability() {
  const saved = trpc.availability.get.useQuery(undefined, { refetchOnWindowFocus: false }).data;
  const utils = trpc.useUtils();
  const [rows, setRows] = useState<Window[] | null>(null);
  useEffect(() => { if (saved) setRows(saved.map(({ weekday, startMinute, endMinute }) => ({ weekday, startMinute, endMinute }))); }, [saved]);
  const save = trpc.availability.set.useMutation({ onSuccess: () => { utils.availability.invalidate(); toast.success("اتحفظت. الطلاب شايفينها دلوقتي."); } });
  if (!rows) return <Loading />;
  const change = (row: Window, over: Partial<Window>) => setRows(rows.map(r => (r === row ? { ...r, ...over } : r)));
  const options = (from: number, to: number) => Array.from({ length: (to - from) / 30 + 1 }, (_, i) => from + i * 30).map(m => <option key={m} value={m}>{m === 1440 ? "نص الليل" : clock(m)}</option>);
  return (
    <Section title="كل أسبوع" note="بتوقيت القاهرة، والحصة نص ساعة. الحصص المحجوزة قبل التعديل بتفضل زي ما هي.">
      <ul className="divide-y">
        {weekdays.map((name, weekday) => {
          const mine = rows.filter(r => r.weekday === weekday);
          const last = mine.at(-1)?.endMinute ?? 960;
          return (
            <li key={name} className="grid gap-3 py-4 sm:grid-cols-[110px_1fr]">
              <p className="pt-2 font-bold">{name}</p>
              <div className="space-y-2">
                {mine.map((r, i) => <div key={i} className="flex items-center gap-2"><select aria-label={`${name} من`} className="input" value={r.startMinute} onChange={e => change(r, { startMinute: +e.target.value })}>{options(0, 1410)}</select><span>لـ</span><select aria-label={`${name} إلى`} className="input" value={r.endMinute} onChange={e => change(r, { endMinute: +e.target.value })}>{options(30, 1440)}</select><button className="btn-danger" onClick={() => setRows(rows.filter(x => x !== r))}>شيل</button></div>)}
                {last <= 1380 && <button className="btn-line" onClick={() => setRows([...rows, { weekday, startMinute: last, endMinute: Math.min(last + 120, 1440) }])}>ضيف وقت</button>}
              </div>
            </li>
          );
        })}
      </ul>
      <button className="btn-main mt-4" disabled={save.isPending} onClick={() => save.mutate(rows)}>احفظ المواعيد</button>
    </Section>
  );
}
