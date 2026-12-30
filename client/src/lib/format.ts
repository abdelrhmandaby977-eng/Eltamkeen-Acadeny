import { ACADEMY_TZ } from "@shared/const";

export const localTz = Intl.DateTimeFormat().resolvedOptions().timeZone;
export const isCairo = localTz === ACADEMY_TZ;
/** كل المواعيد بتتعرض بتوقيت جهاز المستخدم. */
const make = (o: Intl.DateTimeFormatOptions) => { const f = new Intl.DateTimeFormat("ar-EG", o); return (d: Date) => f.format(d); };
export const day = make({ weekday: "long", day: "numeric", month: "long" });
export const time = make({ hour: "numeric", minute: "2-digit" });
export const short = make({ day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
export const num = (n: number) => new Intl.NumberFormat("ar-EG", { maximumFractionDigits: 1 }).format(n);
export const clock = (m: number) => time(new Date(2000, 0, 1, 0, m));
