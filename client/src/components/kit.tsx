import { trpc } from "@/lib/trpc";
import { cloneElement, useId, type ReactElement, type ReactNode } from "react";
import { Link } from "wouter";

export function Logo({ light = false }: { light?: boolean }) {
  return (
    <span className="flex items-center gap-2.5">
      <img src="/icon.svg" alt="" className={`h-10 w-10 rounded-xl ${light ? "ring-1 ring-gold/40" : ""}`} />
      <span className={`font-kufi text-lg font-bold ${light ? "text-white" : "text-brand"}`}>التمكين</span>
    </span>
  );
}

export const Loading = () => <div role="status" className="grid min-h-40 place-items-center text-soft">جاري التحميل…</div>;
export const Empty = ({ children }: { children: ReactNode }) => <p className="rounded-xl border border-dashed px-4 py-8 text-center text-soft">{children}</p>;

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactElement<{ id?: string; "aria-describedby"?: string }> }) {
  const id = useId();
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block font-bold">{label}</label>
      {cloneElement(children, { id, "aria-describedby": hint ? `${id}h` : undefined })}
      {hint && <p id={`${id}h`} className="text-sm text-soft">{hint}</p>}
    </div>
  );
}

export function Section({ title, note, action, children }: { title: string; note?: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="card">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div><h2 className="text-lg">{title}</h2>{note && <p className="mt-1 text-soft">{note}</p>}</div>
        {action}
      </div>
      {children}
    </section>
  );
}

export function SitePage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="min-h-screen">
      <header className="border-b bg-white"><div className="wrap flex items-center justify-between py-4"><Link href="/" aria-label="الرئيسية"><Logo /></Link><Link href="/login" className="font-bold text-leaf">الدخول</Link></div></header>
      <main className="wrap max-w-2xl space-y-6 py-10"><h1 className="text-2xl leading-relaxed">{title}</h1>{children}</main>
    </div>
  );
}

export const useMe = () => trpc.auth.me.useQuery(undefined, { staleTime: 60_000 });
export const values = (form: HTMLFormElement) => Object.fromEntries(Array.from(new FormData(form)).map(([k, v]) => [k, String(v).trim()])) as Record<string, string>;
export const optional = (v?: string) => v || undefined;
export const genderOptions = <><option value="">اختار</option><option value="male">ذكر</option><option value="female">أنثى</option></>;
