import { ACADEMY_TZ } from "./const";

const fmt = new Intl.DateTimeFormat("en-CA", {
  timeZone: ACADEMY_TZ, hourCycle: "h23",
  year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
});

/** أجزاء الوقت بتوقيت القاهرة. */
export function cairoParts(date: Date) {
  const p = Object.fromEntries(fmt.formatToParts(date).map(x => [x.type, x.value]));
  return { year: +p.year, month: +p.month, day: +p.day, minutes: +p.hour * 60 + +p.minute };
}

/**
 * ميعاد بتوقيت القاهرة إلى لحظة UTC، مع مراعاة التوقيت الصيفي.
 * بترجع null لو الوقت مش موجود أصلاً (الساعة اللي بتتشال ليلة بداية الصيفي).
 */
export function cairoToUtc(year: number, month: number, day: number, minutes: number): Date | null {
  const wall = Date.UTC(year, month - 1, day, 0, minutes);
  for (const offset of [120, 180]) {
    const guess = new Date(wall - offset * 60_000);
    const p = cairoParts(guess);
    if (Date.UTC(p.year, p.month - 1, p.day, 0, p.minutes) === wall) return guess;
  }
  return null;
}

export function ageOn(birthDate: string, now = new Date()) {
  const [y, m, d] = birthDate.split("-").map(Number);
  const t = cairoParts(now);
  return t.year - y - (t.month < m || (t.month === m && t.day < d) ? 1 : 0);
}

export const isMinor = (birthDate: string | null, now = new Date()) => !!birthDate && ageOn(birthDate, now) < 18;
