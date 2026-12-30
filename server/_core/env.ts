export const ENV = {
  cookieSecret: process.env.JWT_SECRET ?? "",
  databaseUrl: process.env.DATABASE_URL ?? "",
  isProduction: process.env.NODE_ENV === "production",
  /** عدد البروكسيات قدام السيرفر، عشان نعرف عنوان الزائر الحقيقي. */
  trustProxy: Number(process.env.TRUST_PROXY ?? 1),
  livekitUrl: process.env.LIVEKIT_URL ?? "",
  livekitKey: process.env.LIVEKIT_API_KEY ?? "",
  livekitSecret: process.env.LIVEKIT_API_SECRET ?? "",
  /** يتفتح بعد ترخيص جمع التبرعات بس. */
  donationsOpen: process.env.DONATIONS_OPEN === "true",
  aiKey: process.env.ANTHROPIC_API_KEY ?? "",
  aiModel: process.env.AI_MODEL || "claude-opus-5-6",
  waToken: process.env.WHATSAPP_TOKEN ?? "",
  waPhoneId: process.env.WHATSAPP_PHONE_NUMBER_ID ?? "",
  waAppSecret: process.env.WHATSAPP_APP_SECRET ?? "",
  waVerifyToken: process.env.WHATSAPP_VERIFY_TOKEN ?? "",
  waTemplate: process.env.WHATSAPP_LESSON_TEMPLATE ?? "",
  waNumber: process.env.WHATSAPP_DISPLAY_NUMBER ?? "",
};

export function assertEnv() {
  if (ENV.cookieSecret.length < 32) throw new Error("JWT_SECRET لازم يكون 32 حرف على الأقل.");
  if (!ENV.databaseUrl) throw new Error("DATABASE_URL ناقص.");
}
