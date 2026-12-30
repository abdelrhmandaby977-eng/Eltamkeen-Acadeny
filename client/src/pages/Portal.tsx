import { Loading, Logo, useMe } from "@/components/kit";
import { trpc } from "@/lib/trpc";
import { roleLabels, type AtharRole } from "@shared/athar";
import { Bell, BookOpen, CalendarClock, CalendarDays, GraduationCap, HeartHandshake, Home, Inbox, ListChecks, LogOut, Mail, Menu, MessageCircle, Users, X, type LucideIcon } from "lucide-react";
import { useState, type ComponentType } from "react";
import { Link, Redirect } from "wouter";
import { AdminInbox, Pledges, TeacherRequests, UsersPage } from "./portal/admin";
import AssistantPage from "./portal/Assistant";
import Children from "./portal/Children";
import { Availability, Lessons } from "./portal/Lessons";
import { Messages, Notifications } from "./portal/Messages";
import Overview from "./portal/Overview";
import { Progress, Tasks } from "./portal/Study";

type Page = { path: string; label: string; icon: LucideIcon; roles: AtharRole[]; view: ComponentType<{ role: AtharRole; id: number }> };
const all: AtharRole[] = ["admin", "teacher", "guardian", "student"];
const pages: Page[] = [
  { path: "", label: "الرئيسية", icon: Home, roles: all, view: Overview },
  { path: "lessons", label: "الحصص", icon: CalendarDays, roles: all, view: Lessons },
  { path: "availability", label: "مواعيدي المتاحة", icon: CalendarClock, roles: ["teacher"], view: Availability },
  { path: "children", label: "الأبناء", icon: Users, roles: ["guardian"], view: Children },
  { path: "progress", label: "الحفظ والمراجعة", icon: BookOpen, roles: ["teacher", "guardian", "student"], view: Progress },
  { path: "tasks", label: "المهام والنقاط", icon: ListChecks, roles: ["teacher", "guardian", "student"], view: Tasks },
  { path: "teachers", label: "طلبات المعلمين", icon: GraduationCap, roles: ["admin"], view: TeacherRequests },
  { path: "users", label: "الحسابات", icon: Users, roles: ["admin"], view: UsersPage },
  { path: "inbox", label: "محادثات محتاجة رد", icon: Inbox, roles: ["admin"], view: AdminInbox },
  { path: "pledges", label: "الكفالات", icon: HeartHandshake, roles: ["admin"], view: Pledges },
  { path: "messages", label: "الرسايل", icon: Mail, roles: all, view: Messages },
  { path: "assistant", label: "المساعد", icon: MessageCircle, roles: ["teacher", "guardian", "student"], view: AssistantPage },
  { path: "notifications", label: "الإشعارات", icon: Bell, roles: all, view: Notifications },
];

export default function Portal({ page }: { page: string }) {
  const me = useMe();
  const utils = trpc.useUtils();
  const [open, setOpen] = useState(false);
  const active = me.data?.accountStatus === "active";
  const unread = trpc.platform.notifications.list.useQuery(undefined, { enabled: active, refetchInterval: 30_000 }).data?.filter(n => !n.isRead).length ?? 0;
  const logout = trpc.auth.logout.useMutation({ onSuccess: () => { utils.invalidate(); window.location.href = "/"; } });

  const ack = trpc.auth.ackWatchNotice.useMutation({ onSuccess: () => utils.auth.me.invalidate() });

  if (me.isLoading) return <Loading />;
  if (!me.data) return <Redirect to="/login" />;
  const { role, name, id } = me.data;
  if (me.data.watchNotice) return (
    <main className="wrap grid min-h-screen max-w-xl place-items-center py-10"><div className="card space-y-4 text-center"><h1 className="text-xl">أهلاً يا {name}</h1><p className="text-lg leading-9">حصصك صوت وصورة مع معلمك. ولأنك أقل من 18 سنة، ولي أمرك ممكن يتابع أي حصة عشان يطمن عليك، من غير ما يظهر في الغرفة.</p><button className="btn-main" disabled={ack.isPending} onClick={() => ack.mutate()}>فهمت</button></div></main>
  );
  if (!active) return (
    <main className="wrap grid min-h-screen max-w-xl place-items-center py-10"><div className="card space-y-4 text-center"><h1 className="text-xl">طلبك وصل يا {name}</h1><p className="leading-8 text-soft">الإدارة بتراجع مؤهلاتك. لما حسابك يتفعل ادخل تاني وحدد مواعيدك المتاحة، والطلاب هيبدأوا يحجزوا.</p><button className="btn-line" onClick={() => logout.mutate()}>خروج</button></div></main>
  );

  const nav = pages.filter(p => p.roles.includes(role));
  const current = nav.find(p => p.path === page);
  if (!current) return <Redirect to="/portal" />;
  return (
    <div className="min-h-screen md:grid md:grid-cols-[250px_1fr]">
      <aside className={`${open ? "fixed inset-0 z-40 overflow-y-auto" : "hidden"} bg-deep text-white md:sticky md:top-0 md:block md:h-screen md:overflow-y-auto`}>
        <div className="flex min-h-full flex-col p-4">
          <div className="flex items-center justify-between p-2"><Link href="/"><Logo light /></Link><button className="grid h-11 w-11 place-items-center md:hidden" aria-label="اقفل القائمة" onClick={() => setOpen(false)}><X /></button></div>
          <nav className="mt-5 space-y-1">
            {nav.map(p => <Link key={p.path} href={p.path ? `/portal/${p.path}` : "/portal"} onClick={() => setOpen(false)} aria-current={p === current ? "page" : undefined} className={`flex min-h-11 items-center gap-3 rounded-xl px-3 font-bold transition ${p === current ? "bg-gold text-brand" : "text-white/80 hover:bg-white/10"}`}><p.icon className="h-5 w-5 shrink-0" /><span className="flex-1">{p.label}</span>{p.path === "notifications" && unread > 0 && <span className="rounded-full bg-gold px-2 text-sm text-brand">{unread}</span>}</Link>)}
          </nav>
          <div className="mt-auto border-t border-white/15 pt-4"><p className="px-3 font-bold">{name}</p><p className="px-3 text-white/65">{roleLabels[role]}</p><button onClick={() => logout.mutate()} className="mt-2 flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-white/80 hover:bg-white/10"><LogOut className="h-5 w-5" />خروج</button></div>
        </div>
      </aside>
      <div className="min-w-0">
        <header className="sticky top-0 z-30 flex items-center gap-3 border-b bg-paper px-4 py-3 md:hidden"><button aria-label="افتح القائمة" className="grid h-11 w-11 place-items-center rounded-xl border bg-white" onClick={() => setOpen(true)}><Menu /></button><Logo />{unread > 0 && <Link href="/portal/notifications" className="tag mr-auto bg-gold text-brand">{unread} إشعار</Link>}</header>
        <main className="mx-auto max-w-5xl space-y-6 px-4 py-7 sm:px-8"><h1 className="text-2xl">{current.label}</h1><current.view role={role} id={id} /></main>
      </div>
    </div>
  );
}
