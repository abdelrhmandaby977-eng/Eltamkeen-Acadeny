import type { CreateExpressContextOptions } from "@trpc/server/adapters/express";
import { parse } from "cookie";
import type { User } from "../../drizzle/schema";
import { COOKIE_NAME } from "../../shared/const";
import { userFromSession } from "../auth";

export type TrpcContext = Pick<CreateExpressContextOptions, "req" | "res"> & { user: User | null };

export async function createContext({ req, res }: CreateExpressContextOptions): Promise<TrpcContext> {
  return { req, res, user: await userFromSession(parse(req.headers.cookie ?? "")[COOKIE_NAME]) };
}
