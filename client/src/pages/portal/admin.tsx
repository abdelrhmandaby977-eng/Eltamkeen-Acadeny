import { Empty, Loading, Section } from "@/components/kit";
import { short } from "@/lib/format";
import { trpc } from "@/lib/trpc";
import { roleLabels } from "@shared/athar";
import { useState } from "react";
import { toast } from "sonner";
import { Bubble } from "./Assistant";

const genders = { male: "ذكر", female: "أنثى" } as const;
const statuses = { active: "شغال", pending: "مستني مراجعة", suspended: "موقوف" } as const;

export function TeacherRequests() {
  const utils = trpc.useUtils();
  const list = trpc.admin.teachers.useQuery().data;
  const decide = trpc.admin.decideTeacher.useMutation({ onSuccess: () => utils.admin.invalidate() });
  const pending = list?.filter(t => t.status === "pending");
  return (
    <Section title="محتاجة قرارك" note="راجع الإجازة مع صاحبها قبل الموافقة. المنصة ما بتتحققش منها.">
      {!pending ? <Loading /> : !pending.length ? <Empty>مفيش طلبات.</Empty> : <ul className="divide-y">{pending.map(t => (
        <li key={t.id} className="space-y-3 py-5 first:pt-0">
          <div><p className="font-bold">{t.name}، {genders[t.gender]}</p><p className="text-soft" dir="auto">{[t.email, t.phone].filter(Boolean).join(" · ")}</p></div>
          <p className="whitespace-pre-wrap break-words leading-7">{t.credentials}</p><p className="text-soft">{t.teachesChildren ? "بيعلّم أطفال وكبار" : "كبار بس"}</p>
          <form className="flex flex-wrap items-end gap-3" onSubmit={e => { e.preventDefault(); decide.mutate({ teacherId: t.id, approve: true, maxStudents: Number(new FormData(e.currentTarget).get("max")) }); }}>
            <label className="font-bold">أقصى عدد طلاب <input name="max" type="number" min={1} max={100} defaultValue={10} className="input mt-1 !w-28" /></label>
            <button className="btn-main" disabled={decide.isPending}>وافق</button><button type="button" className="btn-danger" disabled={decide.isPending} onClick={() => decide.mutate({ teacherId: t.id, approve: false, maxStudents: 1 })}>ارفض</button>
          </form>
        </li>
      ))}</ul>}
    </Section>
  );
}

export function UsersPage() {
  const utils = trpc.useUtils();
  const list = trpc.admin.users.useQuery().data;
  const [q, setQ] = useState("");
  const [sure, setSure] = useState("");
  const done = () => { setSure(""); utils.admin.invalidate(); toast.success("تم."); };
  const suspend = trpc.admin.setSuspended.useMutation({ onSuccess: done });
  const move = trpc.admin.changeTeacher.useMutation({ onSuccess: done });
  const rows = list?.filter(u => `${u.name} ${u.email ?? ""}`.toLowerCase().includes(q.trim().toLowerCase()));
  const confirm = (key: string, label: string, run: () => void) => sure === key ? <span className="flex gap-2"><button className="btn-danger" onClick={run}>أكد</button><button className="btn-line" onClick={() => setSure("")}>رجوع</button></span> : <button className="btn-line" onClick={() => setSure(key)}>{label}</button>;
  return (
    <Section title="كل الحسابات" note="إيقاف المعلم أو نقل الطالب بيلغي الحصص الجاية ويبلغ أصحابها.">
      <input aria-label="دور بالاسم أو الإيميل" placeholder="دور بالاسم أو الإيميل" className="input mb-4" value={q} onChange={e => setQ(e.target.value)} />
      {!rows ? <Loading /> : !rows.length ? <Empty>مفيش نتيجة.</Empty> : <ul className="divide-y">{rows.slice(0, 100).map(u => (
        <li key={u.id} className="flex flex-wrap items-center justify-between gap-3 py-4"><div><p className="font-bold">{u.name}</p><p className="text-soft">{roleLabels[u.role]}، {genders[u.gender]}، {statuses[u.accountStatus]}{u.email && <> · <bdi>{u.email}</bdi></>}</p></div>
          <div className="flex flex-wrap gap-2">{u.role === "student" && u.accountStatus === "active" && confirm(`m${u.id}`, "انقله لمعلم تاني", () => move.mutate({ studentId: u.id }))}{u.role !== "admin" && u.accountStatus !== "pending" && confirm(`s${u.id}`, u.accountStatus === "suspended" ? "فعّل" : "أوقف", () => suspend.mutate({ userId: u.id, suspended: u.accountStatus !== "suspended" }))}</div>
        </li>
      ))}</ul>}
      {rows && rows.length > 100 && <p className="mt-3 text-soft">ظاهر أول 100. دور بالاسم عشان توصل للباقي.</p>}
    </Section>
  );
}

export function AdminInbox() {
  const utils = trpc.useUtils();
  const list = trpc.assistant.inbox.useQuery(undefined, { refetchInterval: 15_000 }).data;
  const reply = trpc.assistant.reply.useMutation({ onSuccess: () => utils.assistant.invalidate() });
  if (!list) return <Loading />;
  if (!list.length) return <Empty>مفيش محادثات مستنية رد.</Empty>;
  return <>{list.map(t => (
    <Section key={t.id} title={t.name} note={[t.role && roleLabels[t.role], t.channel === "whatsapp" ? "واتساب" : "من المنصة", short(t.lastInboundAt)].filter(Boolean).join("، ")} action={t.urgent && <span className="tag bg-[#a13d33] text-white">عاجل</span>}>
      <div className="max-h-80 space-y-3 overflow-y-auto">{t.messages.map(m => <Bubble key={m.id} author={m.author}>{m.body}</Bubble>)}</div>
      <form className="mt-4 space-y-3" onSubmit={e => { e.preventDefault(); const form = e.currentTarget; const body = String(new FormData(form).get("body")).trim(); if (body) reply.mutate({ threadId: t.id, body, close: false }, { onSuccess: () => form.reset() }); }}>
        <textarea name="body" aria-label={`رد على ${t.name}`} rows={2} maxLength={2000} className="input" /><div className="flex flex-wrap gap-2"><button className="btn-main" disabled={reply.isPending}>رد</button><button type="button" className="btn-line" onClick={() => reply.mutate({ threadId: t.id, close: true })}>خلصت، رجّعها للمساعد</button></div>
      </form>
    </Section>
  ))}</>;
}

const pledgeKinds = { student: "كفالة طالب", teacher: "كفالة معلم", general: "حسب الاحتياج" } as const;
const pledgeStatus = { new: "جديد", contacted: "اتكلمنا معاه", active: "كفالة شغالة", closed: "مقفول" } as const;
export function Pledges() {
  const utils = trpc.useUtils();
  const open = trpc.sponsorship.open.useQuery().data;
  const list = trpc.sponsorship.list.useQuery().data;
  const set = trpc.sponsorship.setStatus.useMutation({ onSuccess: () => utils.sponsorship.invalidate() });
  return (
    <Section title="طلبات الكفالة" note={open ? "صفحة الكفالة ظاهرة للناس. المنصة بتسجل الطلب بس، ومفيش دفع من خلالها." : "صفحة الكفالة مقفولة عن الناس لحد ما ترخيص جمع التبرعات يطلع."}>
      {!list ? <Loading /> : !list.length ? <Empty>مفيش طلبات.</Empty> : <ul className="divide-y">{list.map(p => (
        <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 py-4"><div><p className="font-bold">{p.name}{p.donorType === "organization" && " (مؤسسة)"}، {pledgeKinds[p.kind]}</p><p className="text-soft"><bdi>{p.phone}</bdi>، {short(p.createdAt)}</p>{p.onBehalfOf && <p>صدقة عن {p.onBehalfOf}</p>}{p.note && <p className="break-words">{p.note}</p>}</div><select aria-label={`حالة طلب ${p.name}`} className="input !w-auto" value={p.status} onChange={e => set.mutate({ id: p.id, status: e.target.value as "new" })}>{Object.entries(pledgeStatus).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></li>
      ))}</ul>}
    </Section>
  );
}
