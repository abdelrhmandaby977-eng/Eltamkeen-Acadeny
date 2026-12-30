import { Logo, useMe } from "@/components/kit";
import { trpc } from "@/lib/trpc";
import { CalendarCheck, DoorClosed, UserRoundCheck } from "lucide-react";
import { Link } from "wouter";

const steps = [
  { icon: UserRoundCheck, title: "سجّل", text: "الكبار يسجلوا بنفسهم، والأطفال أولياء أمورهم يضيفوهم من حسابهم." },
  { icon: CalendarCheck, title: "اختار ميعاد", text: "بتشوف المواعيد الفاضية فعلاً، والمنصة توصلك بمعلم أو معلمة مناسبين وتفضل معاهم." },
  { icon: DoorClosed, title: "ادخل غرفتك", text: "غرفة صوت وصورة للمعلم والطالب بس. وولي أمر اللي أقل من 18 سنة يقدر يتابع حصته." },
];

export default function Home() {
  const me = useMe().data;
  const donations = trpc.sponsorship.open.useQuery().data;
  return (
    <main>
      <section className="pattern bg-deep text-white">
        <header className="wrap flex items-center justify-between py-5">
          <Logo light />
          <Link href={me ? "/portal" : "/login"} className="btn border border-white/30 text-white hover:bg-white/10">{me ? "حسابي" : "الدخول"}</Link>
        </header>
        <div className="wrap grid gap-12 pb-20 pt-10 lg:grid-cols-[1.15fr_.85fr] lg:items-center lg:pb-28 lg:pt-16">
          <div>
            <h1 className="text-3xl leading-[1.7] sm:text-4xl sm:leading-[1.65]">احفظ القرآن مع معلم مُجاز، في غرفة خاصة بيك.</h1>
            <p className="mt-5 max-w-xl text-lg leading-8 text-white/80">أكاديمية غير هادفة للربح للأطفال والشباب وكبار السن. التعليم من غير مقابل، والبنات والسيدات مع معلمات فقط.</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/register" className="btn-gold px-7">ابدأ الحفظ</Link>
              <Link href="/register?role=teacher" className="btn border border-white/30 text-white hover:bg-white/10">انضم كمعلم أو معلمة</Link>
            </div>
          </div>
          <div aria-hidden className="rounded-3xl bg-paper p-5 text-ink shadow-2xl shadow-black/30">
            <div className="flex items-center justify-between"><p className="font-kufi font-bold">غرفة الحصة</p><span className="tag bg-[#e4f0e6] text-leaf">خاصة</span></div>
            <div className="mt-4 grid grid-cols-2 gap-3">
              {["المعلم", "الطالب"].map((who, i) => (
                <div key={who} className={`grid aspect-[3/4] place-items-end rounded-2xl p-3 ${i ? "bg-[#d9e6da]" : "bg-brand text-white"}`}>
                  <svg viewBox="0 0 100 100" className="w-full opacity-80"><circle cx="50" cy="38" r="17" fill={i ? "#2f7463" : "#efd289"} /><path d="M17 96c2-23 16-34 33-34s31 11 33 34z" fill={i ? "#2f7463" : "#efd289"} /></svg>
                  <p className="font-bold">{who}</p>
                </div>
              ))}
            </div>
            <p className="mt-4 rounded-xl bg-white p-3 leading-7 text-soft">الباب بيفتح قبل الميعاد بعشر دقايق، وبيقفل لما الحصة تخلص.</p>
          </div>
        </div>
      </section>

      <section className="wrap py-16">
        <h2 className="text-2xl">إزاي بتبدأ</h2>
        <ol className="mt-8 grid gap-8 md:grid-cols-3">
          {steps.map(s => <li key={s.title} className="border-t-2 border-[#d2a94f] pt-5"><s.icon className="h-7 w-7 text-leaf" /><h3 className="mt-4 text-lg">{s.title}</h3><p className="mt-2 leading-8 text-soft">{s.text}</p></li>)}
        </ol>
      </section>

      <section className="border-y bg-white">
        <div className="wrap grid gap-10 py-16 md:grid-cols-2">
          <div><h2 className="text-xl">لأولياء الأمور</h2><p className="mt-3 leading-8 text-soft">بتحجز لأولادك وتتابع حفظهم ومهامهم من حسابك، وتقدر تتابع حصص أولادك اللي أقل من 18 سنة. رسايل المعلم بتوصلك إنت مش الطفل.</p></div>
          <div><h2 className="text-xl">لو المعلم اعتذر</h2><p className="mt-3 leading-8 text-soft">بيوصلك إشعار فوراً إن الحصة اتأجلت، وتقدر تختار ميعاد بديل. والمساعد بيرد عليك في أي وقت يحجزلك أو يحولك للإدارة.</p></div>
        </div>
      </section>

      {donations && <section className="wrap py-16 text-center"><h2 className="text-2xl">اكفل طالب أو معلم</h2><p className="mx-auto mt-3 max-w-xl leading-8 text-soft">تقدر تكفل باسمك أو صدقة جارية عن حد عزيز عليك.</p><Link href="/sponsor" className="btn-main mt-6">عايز أكفل</Link></section>}

      <footer className="wrap flex flex-wrap items-center justify-between gap-3 py-8 text-soft"><p>أكاديمية التمكين لتحفيظ القرآن الكريم</p><div className="flex gap-5"><Link href="/privacy" className="underline">الخصوصية</Link><a href="https://www.facebook.com/Eltamkeen" className="underline">فيسبوك</a></div></footer>
    </main>
  );
}
