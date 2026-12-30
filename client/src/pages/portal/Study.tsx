import { Empty, Field, Loading, Section, optional, values } from "@/components/kit";
import { num, short } from "@/lib/format";
import { trpc } from "@/lib/trpc";
import type { AtharRole } from "@shared/athar";
import { toast } from "sonner";

const grades = { excellent: "ممتاز", very_good: "جيد جداً", good: "جيد", needs_support: "محتاج دعم" } as const;
const kinds = { memorization: "حفظ", revision: "مراجعة", practice: "تدريب", challenge: "تحدي" } as const;

function useRoster(role: AtharRole) {
  const roster = trpc.lessons.roster.useQuery(undefined, { enabled: role === "teacher" }).data;
  return {
    roster,
    picker: <Field label="الطالب"><select name="student" required className="input"><option value="">اختار</option>{roster?.map(r => <option key={r.studentId} value={`${r.circleId}:${r.studentId}`}>{r.studentName}</option>)}</select></Field>,
    ids: (v: string) => { const [circleId, studentId] = v.split(":").map(Number); return { circleId, studentId }; },
  };
}

export function Progress({ role }: { role: AtharRole }) {
  const utils = trpc.useUtils();
  const list = trpc.platform.progress.list.useQuery().data;
  const { roster, picker, ids } = useRoster(role);
  const record = trpc.platform.progress.record.useMutation();
  return <>
    {role === "teacher" && (roster && !roster.length ? <Section title="سجّل متابعة"><Empty>طلابك هيظهروا هنا بعد أول حجز.</Empty></Section> :
      <Section title="سجّل متابعة" note="النقاط بتتحسب لوحدها، وولي الأمر بيوصله إشعار.">
        <form className="grid gap-5 sm:grid-cols-2" onSubmit={e => {
          e.preventDefault();
          const form = e.currentTarget, v = values(form);
          if (!v.memorizationTo && !v.revisionTo) return void toast.error("اكتب الحفظ أو المراجعة.");
          record.mutate({ ...ids(v.student), memorizationTo: optional(v.memorizationTo), revisionTo: optional(v.revisionTo), tajweedGrade: v.grade as "good", notes: optional(v.notes) }, { onSuccess: () => { form.reset(); utils.platform.invalidate(); toast.success("اتسجلت المتابعة."); } });
        }}>
          {picker}
          <Field label="التجويد"><select name="grade" className="input" defaultValue="very_good">{Object.entries(grades).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
          <Field label="وصل في الحفظ لـ" hint="السورة ورقم الآية."><input name="memorizationTo" maxLength={120} className="input" /></Field>
          <Field label="راجع لحد"><input name="revisionTo" maxLength={120} className="input" /></Field>
          <div className="sm:col-span-2"><Field label="ملاحظات للطالب وولي أمره (اختياري)"><textarea name="notes" rows={2} maxLength={2000} className="input" /></Field></div>
          <div className="sm:col-span-2"><button disabled={record.isPending} className="btn-main">سجّل</button></div>
        </form>
      </Section>)}
    <Section title="آخر المتابعات">
      {!list ? <Loading /> : !list.length ? <Empty>المعلم بيسجل المتابعة بعد الحصة، وهتظهر هنا.</Empty> : <ul className="divide-y">{list.map(r => (
        <li key={r.id} className="flex flex-wrap items-start justify-between gap-3 py-4 first:pt-0"><div><p className="font-bold">{role === "student" ? short(r.recordedAt) : `${r.studentName}، ${short(r.recordedAt)}`}</p>{r.memorizationTo && <p>حفظ لحد {r.memorizationTo}</p>}{r.revisionTo && <p>راجع لحد {r.revisionTo}</p>}{r.notes && <p className="mt-1 text-soft">{r.notes}</p>}</div>{r.tajweedGrade && <span className="tag bg-[#e4f0e6] text-leaf">التجويد: {grades[r.tajweedGrade]}</span>}</li>
      ))}</ul>}
    </Section>
  </>;
}

export function Tasks({ role }: { role: AtharRole }) {
  const utils = trpc.useUtils();
  const list = trpc.platform.tasks.list.useQuery().data;
  const points = trpc.platform.points.list.useQuery(undefined, { enabled: role !== "teacher" }).data;
  const { picker, ids } = useRoster(role);
  const create = trpc.platform.tasks.create.useMutation();
  const done = trpc.platform.completeTask.useMutation({ onSuccess: () => utils.platform.invalidate() });
  return <>
    {role === "teacher" && (
      <Section title="مهمة جديدة">
        <form className="grid gap-5 sm:grid-cols-2" onSubmit={e => {
          e.preventDefault();
          const form = e.currentTarget, v = values(form);
          create.mutate({ ...ids(v.student), title: v.title, taskType: v.type as "revision", pointsAvailable: Number(v.points), dueAt: v.due ? new Date(`${v.due}T23:59`) : undefined }, { onSuccess: () => { form.reset(); utils.platform.invalidate(); toast.success("اتبعتت المهمة."); } });
        }}>
          {picker}
          <Field label="المهمة"><input name="title" required minLength={3} maxLength={200} className="input" /></Field>
          <Field label="النوع"><select name="type" className="input">{Object.entries(kinds).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
          <Field label="لحد يوم (اختياري)"><input name="due" type="date" className="input" /></Field>
          <Field label="النقاط"><input name="points" type="number" min={0} max={100} defaultValue={10} required className="input" /></Field>
          <div className="sm:col-span-2"><button disabled={create.isPending} className="btn-main">ابعت المهمة</button></div>
        </form>
      </Section>
    )}
    <Section title="المهام">
      {!list ? <Loading /> : !list.length ? <Empty>مفيش مهام لسه.</Empty> : <ul className="divide-y">{list.map(t => (
        <li key={t.id} className="flex flex-wrap items-center justify-between gap-3 py-4 first:pt-0"><div><p className="font-bold">{t.title}</p><p className="text-soft">{[role !== "student" && t.studentName, kinds[t.taskType], t.dueAt && `لحد ${short(t.dueAt)}`, `${num(t.pointsAvailable)} نقطة`].filter(Boolean).join("، ")}</p></div>{t.status === "completed" ? <span className="tag bg-[#e4f0e6] text-leaf">خلصت</span> : role === "teacher" && <button className="btn-line" disabled={done.isPending} onClick={() => done.mutate({ taskId: t.id })}>خلصها</button>}</li>
      ))}</ul>}
    </Section>
    {!!points?.length && <Section title="آخر النقاط"><ul className="divide-y">{points.map(p => <li key={p.id} className="flex justify-between gap-3 py-3"><span>{role === "guardian" && `${p.studentName}: `}{p.description}</span><span className="font-bold text-amber">+{num(p.points)}</span></li>)}</ul></Section>}
  </>;
}
