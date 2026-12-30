import { TRPCError } from "@trpc/server";

/** خطأ رسالته مكتوبة للمستخدم. */
export class UserError extends TRPCError {
  constructor(message: string, code: "BAD_REQUEST" | "FORBIDDEN" | "NOT_FOUND" = "BAD_REQUEST") {
    super({ code, message });
  }
}
