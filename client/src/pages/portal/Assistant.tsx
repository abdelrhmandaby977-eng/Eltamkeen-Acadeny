import { Section } from "@/components/kit";
import { trpc } from "@/lib/trpc";
import { useEffect, useRef, useState } from "react";

const quick = ["احجز حصة", "حصصي الجاية", "اعتذر عن حصة", "أكلم الإدارة"];

export default function AssistantPage() {
  const utils = trpc.useUtils();
  const thread = trpc.assistant.thread.useQuery(undefined, { refetchInterval: q => (q.state.data?.needsHuman ? 10_000 : false) }).data;
  const wa = trpc.assistant.whatsapp.useQuery().data;
  const link = trpc.assistant.linkWhatsapp.useMutation();
  const [text, setText] = useState("");
  const end = useRef<HTMLDivElement>(null);
  const send = trpc.assistant.send.useMutation({ onSettled: () => { utils.assistant.thread.invalidate(); utils.lessons.invalidate(); utils.platform.notifications.invalidate(); } });
  const go = (t: string) => { if (t.trim() && !send.isPending) { setText(""); send.mutate({ text: t }); } };
  const messages = thread?.messages ?? [];
  useEffect(() => { end.current?.scrollIntoView({ block: "nearest" }); }, [messages.length, send.isPending]);
  return <>
    <section className="card flex h-[70vh] min-h-96 flex-col !p-0">
      <div className="flex-1 space-y-3 overflow-y-auto p-4 sm:p-6" aria-live="polite">
        <Bubble author="assistant">أهلاً بيك. أقدر أحجزلك، أو أعرّفك حصصك، أو ألغي حصة، أو أحوّلك للإدارة.</Bubble>
        {messages.map(m => <Bubble key={m.id} author={m.author}>{m.body}</Bubble>)}
        {send.isPending && <Bubble author="person">{send.variables.text}</Bubble>}
        {thread?.needsHuman && !send.isPending && <p className="text-center text-soft">المحادثة مع الإدارة دلوقتي. ردهم هيظهر هنا.</p>}
        <div ref={end} />
      </div>
      <div className="border-t p-3">
        <div className="mb-3 flex gap-2 overflow-x-auto">{quick.map(q => <button key={q} className="btn-line shrink-0" onClick={() => go(q)}>{q}</button>)}</div>
        <form className="flex gap-2" onSubmit={e => { e.preventDefault(); go(text); }}><input aria-label="رسالتك" value={text} onChange={e => setText(e.target.value)} maxLength={1500} placeholder="اكتب رسالتك" className="input" /><button disabled={send.isPending || !text.trim()} className="btn-main">ابعت</button></form>
      </div>
    </section>
    {wa?.ready && <Section title="واتساب" note={wa.linked ? "رقمك مربوط، ومواعيدك بتوصلك عليه." : "اربط رقمك عشان تحجز وتوصلك التنبيهات على واتساب."} action={<button className="btn-line" onClick={() => link.mutate()}>{wa.linked ? "غيّر الرقم" : "اربط واتساب"}</button>}>
      {link.data && <p className="leading-8">ابعت الكود <b dir="ltr">{link.data.code}</b> من واتساب لرقم <b dir="ltr">{link.data.number}</b> خلال 15 دقيقة. ما تديهوش لحد.</p>}
    </Section>}
  </>;
}

export function Bubble({ author, children }: { author: "person" | "assistant" | "staff"; children: string }) {
  const mine = author === "person";
  return <div className={`flex ${mine ? "" : "justify-end"}`}><div className={`max-w-[85%] whitespace-pre-wrap break-words rounded-2xl px-4 py-3 leading-7 ${mine ? "bg-brand text-white" : author === "staff" ? "bg-gold" : "bg-[#eef2ea]"}`}>{author === "staff" && <span className="block text-sm font-bold">الإدارة</span>}{children}</div></div>;
}
