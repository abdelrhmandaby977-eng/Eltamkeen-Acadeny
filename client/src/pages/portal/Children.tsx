import { Empty, Field, Loading, Section, genderOptions, values } from "@/components/kit";
import { trpc } from "@/lib/trpc";
import { useState } from "react";
import { toast } from "sonner";

export default function Children() {
  const utils = trpc.useUtils();
  const kids = trpc.family.children.useQuery().data;
  const [resetting, setResetting] = useState(0);
  const add = trpc.family.addChild.useMutation();
  const reset = trpc.family.resetChildPassword.useMutation({ onSuccess: () => { setResetting(0); toast.success("اتغيرت كلمة السر."); } });
  return <>
    <Section title="أولادك">
      {!kids ? <Loading /> : !kids.length ? <Empty>لسه ما ضفتش حد. املا البيانات اللي تحت.</Empty> : <ul className="divide-y">{kids.map(k => (
        <li key={k.id} className="py-3">
          <div className="flex items-center justify-between gap-3"><p className="font-bold">{k.name}</p><button className="btn-line" onClick={() => setResetting(resetting === k.id ? 0 : k.id)}>غيّر كلمة السر</button></div>
          {resetting === k.id && <form className="mt-3 flex flex-wrap items-end gap-3" onSubmit={e => { e.preventDefault(); reset.mutate({ studentId: k.id, password: String(new FormData(e.currentTarget).get("password")) }); }}><div className="min-w-56 flex-1"><Field label="كلمة السر الجديدة"><input name="password" type="password" required minLength={8} autoComplete="new-password" dir="ltr" className="input" /></Field></div><button className="btn-main" disabled={reset.isPending}>احفظ</button></form>}
        </li>
      ))}</ul>}
    </Section>
    <Section title="ضيف ابنك أو بنتك" note="للي أقل من 18 سنة. هيدخل باسم المستخدم وكلمة السر دول، وأول مرة هنقوله إنك ممكن تتابع حصصه.">
      <form className="grid gap-5 sm:grid-cols-2" onSubmit={e => {
        e.preventDefault();
        const form = e.currentTarget, v = values(form);
        add.mutate({ name: v.name, username: v.username, password: String(new FormData(form).get("password")), gender: v.gender as "male", birthDate: v.birthDate }, { onSuccess: () => { utils.family.invalidate(); form.reset(); toast.success(`اتضاف ${v.name}. تقدر تحجزله من صفحة الحصص.`); } });
      }}>
        <Field label="الاسم"><input name="name" required minLength={3} className="input" /></Field>
        <Field label="النوع"><select name="gender" required className="input">{genderOptions}</select></Field>
        <Field label="تاريخ الميلاد"><input name="birthDate" type="date" required className="input" /></Field>
        <Field label="اسم المستخدم" hint="حروف إنجليزي وأرقام، 4 على الأقل."><input name="username" required minLength={4} maxLength={30} dir="ltr" autoComplete="off" className="input" /></Field>
        <Field label="كلمة السر" hint="8 حروف على الأقل."><input name="password" type="password" required minLength={8} autoComplete="new-password" dir="ltr" className="input" /></Field>
        <div className="sm:col-span-2"><button disabled={add.isPending} className="btn-main">ضيف</button></div>
      </form>
    </Section>
  </>;
}
