import { initTRPC, TRPCError } from "@trpc/server";
import superjson from "superjson";
import type { AtharRole } from "../../shared/athar";
import { UNAUTHED_ERR_MSG } from "../../shared/const";
import type { TrpcContext } from "./context";

const t = initTRPC.context<TrpcContext>().create({
  transformer: superjson,
  errorFormatter({ shape, error }) {
    if (error.code !== "INTERNAL_SERVER_ERROR") return shape;
    // رسائل قاعدة البيانات ما تطلعش للمستخدم. أخطاء أثر الأصلية نصها عربي ومقصود.
    const readable = /^[\u0600-\u06FF]/.test(error.message);
    if (!readable) console.error(error);
    return { ...shape, message: readable ? error.message : "حصلت مشكلة عندنا. جرب تاني.", data: { ...shape.data, stack: undefined } };
  },
});

export const router = t.router;
export const publicProcedure = t.procedure;

export const protectedProcedure = t.procedure.use(({ ctx, next }) => {
  if (!ctx.user) throw new TRPCError({ code: "UNAUTHORIZED", message: UNAUTHED_ERR_MSG });
  if (ctx.user.accountStatus !== "active") throw new TRPCError({ code: "FORBIDDEN", message: "حسابك لسه تحت المراجعة." });
  return next({ ctx: { ...ctx, user: ctx.user } });
});

export const roleProcedure = (...roles: AtharRole[]) =>
  protectedProcedure.use(({ ctx, next }) => {
    if (!roles.includes(ctx.user.role)) throw new TRPCError({ code: "FORBIDDEN", message: "لا تملك الصلاحية لتنفيذ هذا الإجراء." });
    return next();
  });
