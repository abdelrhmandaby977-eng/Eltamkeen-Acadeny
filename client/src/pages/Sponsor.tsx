import { Field, Loading, SitePage, optional, values } from "@/components/kit";
import { trpc } from "@/lib/trpc";

export default function Sponsor() {
  const open = trpc.sponsorship.open.useQuery();
  const pledge = trpc.sponsorship.pledge.useMutation();
  if (open.isLoading) return <Loading />;
  if (!open.data) return <SitePage title="الكفالة"><p className="card leading-8">باب الكفالة والتبرعات لسه ما اتفتحش. هنعلن عنه بعد ما التراخيص تخلص.</p></SitePage>;
  if (pledge.isSuccess) return <SitePage title="وصلنا طلبك"><p className="card leading-8">جزاك الله خيراً. الإدارة هتتواصل معاك بالتفاصيل.</p></SitePage>;
  return (
    <SitePage title="اكفل طالب أو معلم">
      <form className="card space-y-5" onSubmit={e => { e.preventDefault(); const v = values(e.currentTarget); pledge.mutate({ kind: v.kind as "student", donorType: v.donorType as "individual", name: v.name, phone: v.phone, onBehalfOf: optional(v.onBehalfOf), note: optional(v.note) }); }}>
        <p className="leading-8 text-soft">سيب بياناتك والإدارة تكلمك. مفيش دفع من هنا، وبيانات الطلاب بتفضل خاصة.</p>
        <Field label="عايز تكفل"><select name="kind" className="input"><option value="student">طالب</option><option value="teacher">معلم أو معلمة</option><option value="general">حسب احتياج الأكاديمية</option></select></Field>
        <Field label="بصفتك"><select name="donorType" className="input"><option value="individual">فرد</option><option value="organization">جمعية أو مؤسسة</option></select></Field>
        <Field label="الاسم"><input name="name" required minLength={3} className="input" /></Field>
        <Field label="الموبايل"><input name="phone" required type="tel" dir="ltr" className="input" /></Field>
        <Field label="صدقة عن (اختياري)" hint="اسم حد عزيز عليك تحب الأجر يوصله."><input name="onBehalfOf" maxLength={160} className="input" /></Field>
        <Field label="ملاحظات (اختياري)"><textarea name="note" maxLength={1000} rows={3} className="input" /></Field>
        <button disabled={pledge.isPending} className="btn-main w-full">ابعت</button>
      </form>
    </SitePage>
  );
}
