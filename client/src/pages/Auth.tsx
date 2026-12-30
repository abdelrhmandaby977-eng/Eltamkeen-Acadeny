import { Field, SitePage, genderOptions, optional, values } from "@/components/kit";
import { trpc } from "@/lib/trpc";
import { useState, type FormEvent } from "react";
import { Link, useLocation } from "wouter";

function useEnter() {
  const utils = trpc.useUtils();
  const [, go] = useLocation();
  return async () => { await utils.invalidate(); go("/portal"); };
}

export function Login() {
  const login = trpc.auth.login.useMutation({ onSuccess: useEnter() });
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const v = values(e.currentTarget);
    login.mutate({ login: v.login, password: String(new FormData(e.currentTarget).get("password")) });
  };
  return (
    <SitePage title="الدخول لحسابك">
      <form onSubmit={submit} className="card space-y-5">
        <Field label="الإيميل أو اسم المستخدم" hint="الأطفال بيدخلوا باسم المستخدم اللي ولي الأمر عمله."><input name="login" required autoComplete="username" dir="ltr" className="input" /></Field>
        <Field label="كلمة السر"><input name="password" type="password" required autoComplete="current-password" dir="ltr" className="input" /></Field>
        <button disabled={login.isPending} className="btn-main w-full">{login.isPending ? "جاري الدخول…" : "ادخل"}</button>
      </form>
      <p>معندكش حساب؟ <Link href="/register" className="font-bold text-leaf underline">سجّل دلوقتي</Link></p>
    </SitePage>
  );
}

const roles = [
  { key: "student", title: "طالب", text: "عندي 18 سنة أو أكتر" },
  { key: "guardian", title: "ولي أمر", text: "هضيف أولادي من حسابي" },
  { key: "teacher", title: "معلم أو معلمة", text: "معايا إجازة وعايز أعلّم" },
] as const;

export function Register() {
  const asked = new URLSearchParams(window.location.search).get("role");
  const [role, setRole] = useState<(typeof roles)[number]["key"]>(roles.find(r => r.key === asked)?.key ?? "student");
  const register = trpc.auth.register.useMutation({ onSuccess: useEnter() });
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const v = values(e.currentTarget);
    register.mutate({
      role, name: v.name, email: v.email, phone: optional(v.phone), password: String(new FormData(e.currentTarget).get("password")), gender: v.gender as "male" | "female",
      birthDate: optional(v.birthDate), credentials: optional(v.credentials), teachesChildren: role === "teacher" ? v.teachesChildren === "on" : undefined, acceptPolicy: true,
    });
  };
  return (
    <SitePage title="حساب جديد">
      <form onSubmit={submit} className="card space-y-5">
        <fieldset><legend className="mb-2 font-bold">إنت مين؟</legend>
          <div className="grid gap-2 sm:grid-cols-3">
            {roles.map(r => <label key={r.key} className={`cursor-pointer rounded-xl border p-3 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-leaf ${role === r.key ? "border-leaf bg-[#eef6ef]" : ""}`}><input type="radio" name="role" className="sr-only" checked={role === r.key} onChange={() => setRole(r.key)} /><span className="block font-bold">{r.title}</span><span className="text-sm text-soft">{r.text}</span></label>)}
          </div>
        </fieldset>
        <Field label="الاسم"><input name="name" required minLength={3} maxLength={160} autoComplete="name" className="input" /></Field>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="النوع" hint={role === "guardian" ? undefined : "عشان الطالبات يكونوا مع معلمات."}><select name="gender" required className="input">{genderOptions}</select></Field>
          {role === "student" && <Field label="تاريخ الميلاد"><input name="birthDate" type="date" required className="input" /></Field>}
          <Field label="الموبايل (اختياري)"><input name="phone" type="tel" dir="ltr" autoComplete="tel" className="input" /></Field>
        </div>
        {role === "teacher" && <>
          <Field label="المؤهلات والإجازات" hint="الرواية، والشيخ المجيز، وسنين الخبرة. الإدارة هتراجعها قبل تفعيل حسابك."><textarea name="credentials" required minLength={10} maxLength={3000} rows={4} className="input" /></Field>
          <label className="flex items-center gap-3"><input type="checkbox" name="teachesChildren" defaultChecked className="h-5 w-5 accent-leaf" />بعلّم أطفال كمان</label>
        </>}
        <Field label="الإيميل"><input name="email" type="email" required autoComplete="email" dir="ltr" className="input" /></Field>
        <Field label="كلمة السر" hint="8 حروف على الأقل."><input name="password" type="password" required minLength={8} autoComplete="new-password" dir="ltr" className="input" /></Field>
        <label className="flex items-start gap-3 leading-7"><input type="checkbox" required className="mt-1 h-5 w-5 shrink-0 accent-leaf" /><span>قريت <Link href="/privacy" target="_blank" className="font-bold text-leaf underline">سياسة الخصوصية</Link> وموافق عليها، ومنها إن حصص اللي أقل من 18 سنة ممكن يتابعها ولي الأمر.</span></label>
        <button disabled={register.isPending} className="btn-main w-full">{register.isPending ? "جاري التسجيل…" : "اعمل الحساب"}</button>
      </form>
      <p>عندك حساب؟ <Link href="/login" className="font-bold text-leaf underline">ادخل</Link></p>
    </SitePage>
  );
}
