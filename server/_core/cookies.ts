import type { CookieOptions } from "express";
import { ENV } from "./env";

export const sessionCookie = (): CookieOptions => ({ httpOnly: true, path: "/", sameSite: "lax", secure: ENV.isProduction });
