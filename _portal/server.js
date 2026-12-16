import express from "express";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { randomUUID, timingSafeEqual } from "node:crypto";
import { fileURLToPath, pathToFileURL } from "node:url";
import { init, scoped, tx, hash, secret } from "./db.js";
import { state, act } from "./actions.js";
import { fail, ics } from "./calendar.js";
import { queue, drain, inbox, sweep, code, configured } from "./mail.js";

const root = fileURLToPath(new URL("../", import.meta.url));
export function appFor(demo = false) {
  const app = express();
  const origin = process.env.ORIGIN;
  if (
    !demo &&
    (!origin?.startsWith("https://") ||
      new URL(origin).origin !== origin ||
      !(process.env.LINK_SECRET?.length >= 40))
  )
    throw Error("Set HTTPS ORIGIN and a random LINK_SECRET (40+ characters)");
  if (demo && new URL(origin).hostname !== "127.0.0.1")
    throw Error("Demo must stay on loopback");
  app.disable("x-powered-by");
  if (!demo && process.env.PROXY_HOPS === "1") app.set("trust proxy", 1);
  const pages = "https://nalinikantheti.github.io";
  app.all("/api/inquiries", (req, res, next) => {
    if (!demo && req.get("origin") === pages) {
      res.set({
        "Access-Control-Allow-Origin": pages,
        "Access-Control-Allow-Headers": "Content-Type",
        "Access-Control-Allow-Methods": "POST",
      });
      if (req.method === "OPTIONS") return res.sendStatus(204);
    }
    next();
  });
  app.use(
    "/api",
    helmet(),
    (req, res, next) => {
      res.set("Cache-Control", "private, no-store");
      if (demo && req.headers.host !== new URL(origin).host)
        fail("Invalid host", 403);
      if (
        req.method === "POST" &&
        ((req.get("origin") !== origin &&
          !(
            !demo &&
            req.originalUrl === "/api/inquiries" &&
            req.get("origin") === pages
          )) ||
          !req.is("application/json"))
      )
        fail("Origin or content type rejected", 403);
      next();
    },
    express.json({ limit: "12mb" }),
  );
  app.post(
    "/api/inquiries",
    rateLimit({ windowMs: 900000, limit: 10 }),
    async (req, res) => {
      const { id, name, email, message } = z
        .object({
          id: z.uuid(),
          name: z.string().trim().min(1).max(200),
          email: z.email().max(254),
          message: z.string().trim().min(1).max(24000),
        })
        .parse(req.body);
      await tx(async (q) => {
        const [row] = await q(
          "insert into inquiries(id,name,email,message) values($1,$2,$3,$4) on conflict do nothing returning id",
          id,
          name,
          email,
          message,
        );
        if (!row) return;
        const [owner] = await q(
          "select id from accounts where role='admin' and active limit 1",
        );
        if (!owner) fail("No active administrator", 503);
        await q(
          "insert into mail(event,kind,account,subject,body) values($1,'inquiry',$2,'New tutoring inquiry',$3)",
          id,
          owner.id,
          message,
        );
      });
      res.json({ success: true });
      drain(demo).catch(() => console.error("Mail worker unavailable"));
    },
  );
  if (demo)
    app.get("/api/demo", (_, res) =>
      res.json({ messages: Array.from(inbox.values()).reverse() }),
    );
  const cookie = demo ? "nn_demo" : "__Host-nn";
  const opts = { httpOnly: true, sameSite: "lax", secure: !demo, path: "/" };
  function session(req) {
    return hash(
      req.headers.cookie
        ?.split("; ")
        .find((x) => x.startsWith(cookie + "="))
        ?.split("=")[1] || "",
    );
  }
  app.post(
    "/api/login",
    rateLimit({ windowMs: 900000, limit: demo ? 100 : 12 }),
    async (req, res) => {
      if (!demo && !configured())
        fail("Email sign-in unavailable. Contact Nalini.", 503);
      const email = z.email().toLowerCase().parse(req.body.email);
      await tx(async (q) => {
        const [a] = await q(
          `select * from accounts where active and email=$1 and (role='admin' or exists(select from links l join students s on l.student=s.id where l.account=accounts.id and s.active))`,
          email,
        );
        if (!demo && a?.role === "admin" && process.env.ADMIN_PASSWORD) {
          const password = z
            .string()
            .max(512)
            .catch("")
            .parse(req.body.password);
          if (
            !timingSafeEqual(
              Buffer.from(hash(password)),
              Buffer.from(hash(process.env.ADMIN_PASSWORD)),
            )
          )
            return;
        }
        if (a) await queue(q, "login", randomUUID(), null, null, a);
      });
      res.json({ ok: true });
      drain(demo).catch(() => console.error("Mail worker unavailable"));
    },
  );
  app.post("/api/access", async (req, res) => {
    const [id, key] = z
      .string()
      .regex(/^[a-f0-9-]{36}\.[a-f0-9]{64}$/)
      .parse(req.body.token)
      .split(".");
    if (!timingSafeEqual(Buffer.from(code(id)), Buffer.from(key)))
      fail("Invalid link", 403);
    const token = secret();
    await tx(async (q) => {
      const [user] = await q(
        `update invites i set used=true from mail m join accounts a on a.id=m.account where i.mail=$1 and m.id=i.mail and not i.used and i.expires>now() and a.active and m.status in ('Simulated','Accepted') and (a.role='admin' or exists(select from links l join students s on s.id=l.student where l.account=a.id and s.active)) returning a.id`,
        id,
      );
      if (!user)
        fail("Link used or expired. Request another sign-in link.", 403);
      await q(
        "insert into sessions values($1,$2,now()+interval '12 hours')",
        hash(token),
        user.id,
      );
    });
    res.cookie(cookie, token, { ...opts, maxAge: 43200000 }).json({ ok: true });
  });
  app.post("/api/logout", async (req, res) => {
    await tx((q) => q("delete from sessions where token=$1", session(req)));
    res.clearCookie(cookie, opts).json({ ok: true });
  });
  async function authorized(req, fn) {
    return tx(async (q) => {
      const [a] = await q(
        "select a.* from accounts a join sessions s on s.account=a.id where s.token=$1 and s.expires>now() and a.active",
        session(req),
      );
      if (!a) fail("Please sign in", 401);
      return fn(q, a);
    });
  }
  app.get("/api/state", async (req, res) => {
    try {
      res.json(await authorized(req, (q, a) => state(q, a, demo)));
    } catch (e) {
      if (e.http === 401) res.json({ demo, email: demo || configured() });
      else throw e;
    }
  });
  app.post("/api/do/:action", async (req, res) => {
    const result = await authorized(req, (q, a) =>
      act(q, a, req.params.action, req.body),
    );
    if (demo) await drain(true);
    res.json(result || { ok: true });
    if (!demo)
      drain(false).catch(() => console.error("Mail worker unavailable"));
  });
  app.get("/api/:type/:id", async (req, res) => {
    const response = await authorized(req, (q, a) =>
      scoped(q, a.id, async () => {
        const id = z.uuid().parse(req.params.id);
        if (req.params.type === "file") {
          const [r] = await q("select * from files where resource=$1", id);
          if (!r) fail("File unavailable", 404);
          return {
            type: "application/pdf",
            filename: "resource.pdf",
            body: r.bytes,
          };
        }
        if (req.params.type !== "calendar") fail("Not found", 404);
        const [r] = await q(
          "select * from bookings where id=$1 and status in ('Confirmed','Cancelled')",
          id,
        );
        if (!r) fail("Calendar event unavailable", 404);
        return { type: "text/calendar", filename: "session.ics", body: ics(r) };
      }),
    );
    res.type(response.type).attachment(response.filename).send(response.body);
  });
  app.use(
    "/nalinisnerds/portal",
    helmet({
      contentSecurityPolicy: {
        directives: {
          "upgrade-insecure-requests": demo ? null : [],
          "frame-ancestors": ["'none'"],
          "form-action": ["'self'"],
        },
      },
      strictTransportSecurity: !demo,
    }),
    express.static(root + "nalinisnerds/portal"),
  );
  app.get("/nalinisnerds/portal-config.js", (_, res) =>
    res.type("js").send("window.portalOrigin=location.origin;"),
  );
  app.use("/nalinisnerds", express.static(root + "nalinisnerds"));
  app.use("/assets/fonts", express.static(root + "assets/fonts"));
  app.use("/assets/documents", express.static(root + "assets/documents"));
  app.get(
    ["/fonts.css", "/inquiry.js", "/assets/nalini-headshot.jpg"],
    (req, res) => res.sendFile(root + req.path.substring(1)),
  );
  app.get("/", (_, res) => res.redirect("https://nalinikantheti.github.io/"));
  app.use((err, req, res, next) => {
    if (err instanceof z.ZodError)
      return res.status(400).json({
        error:
          "Check " +
          err.issues[0].path.join(" ") +
          " · " +
          err.issues[0].message,
      });
    if (["23505", "23P01", "23503", "23514"].includes(err.code))
      return res.status(409).json({
        error:
          "Duplicate, conflicting or invalid record. Refresh and check the details.",
      });
    if (!err.http) console.error("Request failed:", err.code || err.name);
    res
      .status(err.http || err.status || 500)
      .json({ error: err.http ? err.message : "Could not process request." });
  });
  return app;
}
export function run(demo = false) {
  const server = appFor(demo).listen(
    demo ? 4173 : Number(process.env.PORT || 3000),
    demo ? "127.0.0.1" : process.env.HOST || "127.0.0.1",
    () => console.log("Portal:", process.env.ORIGIN + "/nalinisnerds/portal/"),
  );
  const tick = () =>
    sweep(demo).catch(() => console.error("Check mail worker and database"));
  tick();
  setInterval(tick, 60000).unref();
  return server;
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  init(process.env.DATABASE_URL);
  run();
}
