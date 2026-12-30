import { Empty, Loading, Section } from "@/components/kit";
import { num } from "@/lib/format";
import { trpc } from "@/lib/trpc";
import type { AtharRole } from "@shared/athar";
import { Link } from "wouter";
import { LessonRow } from "./Lessons";

const start: Record<AtharRole, [string, string, string]> = {
  student: ["احجز حصة", "/portal/lessons", "لسه مفيش حصص جاية. اختار ميعاد يناسبك."],
  guardian: ["احجز لأولادك", "/portal/lessons", "لسه مفيش حصص جاية. ضيف أولادك من صفحة الأبناء، وبعدها احجزلهم."],
  teacher: ["حدد مواعيدك", "/portal/availability", "لسه مفيش حصص جاية. الطلاب بيحجزوا من المواعيد اللي إنت محددها."],
  admin: ["طلبات المعلمين", "/portal/teachers", "مفيش حصص جاية."],
};

export default function Overview({ role }: { role: AtharRole }) {
  const lessons = trpc.lessons.list.useQuery(undefined, { refetchInterval: 60_000 });
  const impact = trpc.admin.impact.useQuery(undefined, { enabled: role === "admin" }).data;
  const [label, href, empty] = start[role];
  const next = lessons.data?.filter(l => ["scheduled", "in_progress"].includes(l.status) && l.endsAt! > new Date()).slice(0, 4);
  return <>
    {impact && (
      <Section title="أرقام الأكاديمية" note="أرقام فعلية من المنصة، تقدر تعرضها على الجمعيات.">
        <dl className="grid grid-cols-2 gap-5 sm:grid-cols-5">
          {([["طالب", impact.students], ["معلم ومعلمة", impact.teachers], ["طلب معلم مستني", impact.pendingTeachers], ["حصة تمت", impact.lessonsDone], ["ساعة تعليم", impact.teachingHours]] as const).map(([k, v]) => <div key={k} className="flex flex-col-reverse"><dt className="text-soft">{k}</dt><dd className="font-kufi text-2xl font-bold">{num(v)}</dd></div>)}
        </dl>
      </Section>
    )}
    <Section title="الحصص الجاية" action={<Link href={href} className="btn-main">{label}</Link>}>
      {!next ? <Loading /> : next.length ? <ul className="divide-y">{next.map(l => <LessonRow key={l.id} lesson={l} role={role} />)}</ul> : <Empty>{empty}</Empty>}
    </Section>
  </>;
}
