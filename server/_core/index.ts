import "dotenv/config";
import express from "express";
import { createServer } from "http";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { ROOM_GRACE_MINUTES } from "../../shared/const";
import { finishEndedLessons } from "../lessons";
import { closeRoom } from "../rooms";
import { pushLessonNotifications, registerWhatsapp, whatsappReady } from "../whatsapp";
import { appRouter } from "../routers";
import { createContext } from "./context";
import { assertEnv, ENV } from "./env";

async function sweep() {
  try {
    const ids = await finishEndedLessons(new Date(Date.now() - ROOM_GRACE_MINUTES * 60_000));
    await Promise.all(ids.map(closeRoom));
    if (whatsappReady()) await pushLessonNotifications();
  } catch (error) {
    console.error("[sweep]", error);
  }
}

async function startServer() {
  assertEnv();
  const app = express();
  const server = createServer(app);
  app.disable("x-powered-by");
  app.set("trust proxy", ENV.trustProxy);
  app.use((_req, res, next) => {
    res.set({ "X-Content-Type-Options": "nosniff", "X-Frame-Options": "DENY", "Referrer-Policy": "same-origin", "Permissions-Policy": "camera=(self), microphone=(self)" });
    next();
  });
  app.get("/healthz", (_req, res) => void res.send("ok"));
  registerWhatsapp(app);
  app.use("/api/trpc", express.json({ limit: "200kb" }), createExpressMiddleware({ router: appRouter, createContext }));
  if (process.env.NODE_ENV === "development") await (await import("./vite")).setupVite(app, server);
  else (await import("./static")).serveStatic(app);

  const port = Number(process.env.PORT || 3000);
  server.listen(port, () => console.log(`http://localhost:${port}/`));
  setInterval(sweep, 30_000);
}

startServer().catch(error => {
  console.error(error);
  process.exit(1);
});
