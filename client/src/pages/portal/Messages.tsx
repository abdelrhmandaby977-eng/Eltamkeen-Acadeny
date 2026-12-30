import { Empty, Field, Loading, Section, values } from "@/components/kit";
import { short } from "@/lib/format";
import { trpc } from "@/lib/trpc";
import { roleLabels, type AtharRole } from "@shared/athar";
import { useEffect } from "react";
import { toast } from "sonner";
import { Link } from "wouter";

export function Messages({ role, id }: { role: AtharRole; id: number }) {
  const utils = trpc.useUtils();
  const people = trpc.platform.messages.recipients.useQuery().data;
  const list = trpc.platform.messages.list.useQuery(undefined, { refetchInterval: 20_000 }).data;
  const send = trpc.platform.messages.send.useMutation();
  const read = trpc.platform.messages.markIncomingRead.useMutation();
  const unread = list?.some(m => m.recipientId === id && !m.isRead);
  useEffect(() => { if (unread) read.mutate(); }, [unread]);
  return <>
    <Section title="رسالة جديدة" note={role === "teacher" ? "رسايل الطلاب اللي أقل من 18 سنة بتروح لولي الأمر." : undefined}>
      {people && !people.length ? <Empty>هتقدر تراسل لما يبقى فيه حصص بينكم. للإدارة استخدم صفحة المساعد.</Empty> :
        <form className="space-y-4" onSubmit={e => { e.preventDefault(); const form = e.currentTarget, v = values(form); send.mutate({ recipientId: Number(v.to), body: v.body }, { onSuccess: () => { form.reset(); utils.platform.messages.invalidate(); toast.success("اتبعتت."); } }); }}>
          <Field label="إلى"><select name="to" required className="input"><option value="">اختار</option>{people?.map(p => <option key={p.id} value={p.id}>{p.name} ({roleLabels[p.role]})</option>)}</select></Field>
          <Field label="الرسالة"><textarea name="body" required maxLength={2000} rows={3} className="input" /></Field>
          <button disabled={send.isPending} className="btn-main">ابعت</button>
        </form>}
    </Section>
    <Section title="آخر الرسايل">{!list ? <Loading /> : !list.length ? <Empty>مفيش رسايل.</Empty> : <ul className="divide-y">{list.map(m => <li key={m.id} className="py-4 first:pt-0"><p className="text-soft">{m.senderId === id ? `إلى ${m.recipientName}` : `من ${m.senderName}`}، {short(m.createdAt)}</p><p className="mt-1 whitespace-pre-wrap break-words leading-7">{m.body}</p></li>)}</ul>}</Section>
  </>;
}

// أثر بتخزن روابط زي /progress، وصفحاتنا تحت /portal.
const target = (href: string | null) => (href ? `/portal${href.replace(/^\/portal/, "")}` : null);

export function Notifications() {
  const utils = trpc.useUtils();
  const list = trpc.platform.notifications.list.useQuery().data;
  const read = trpc.platform.notifications.markAllRead.useMutation({ onSuccess: () => utils.platform.notifications.invalidate() });
  return (
    <Section title="آخر الإشعارات" action={list?.some(n => !n.isRead) && <button className="btn-line" onClick={() => read.mutate()}>علّمها مقروءة</button>}>
      {!list ? <Loading /> : !list.length ? <Empty>مفيش إشعارات.</Empty> : <ul className="divide-y">{list.map(n => {
        const href = target(n.href);
        return <li key={n.id} className="py-4 first:pt-0"><p className="flex items-center gap-2 font-bold">{!n.isRead && <span className="h-2.5 w-2.5 rounded-full bg-[#c4933a]"><span className="sr-only">جديد</span></span>}{n.title}</p><p className="mt-1 leading-7">{n.body}</p><p className="mt-1 text-soft">{short(n.createdAt)}{href && <> <Link href={href} className="mr-2 font-bold text-leaf underline">افتح</Link></>}</p></li>;
      })}</ul>}
    </Section>
  );
}
