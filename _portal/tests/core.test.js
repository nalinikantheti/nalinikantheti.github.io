import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { randomUUID } from "node:crypto";
import { local } from "../local.js";
import { tx, secret, scoped } from "../db.js";
import { appFor } from "../server.js";
import { seed } from "../seed.js";
import { drain, inbox, templates, sweep } from "../mail.js";
import { start, now, ics } from "../calendar.js";

const base = "http://127.0.0.1:4174";
let stop, server, url;
before(async () => {
  process.env.ORIGIN = base;
  process.env.LINK_SECRET = secret();
  delete process.env.RESEND_API_KEY;
  stop = await local(55885, mkdtempSync(tmpdir() + "/nn-test-"));
  await seed();
  server = appFor(true).listen(4174, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  url = "http://127.0.0.1:" + server.address().port;
});
after(async () => {
  server?.close();
  await stop?.();
});
async function api(cookie, path, p, status = 200) {
  const r = await fetch(url + "/api/" + path, {
    headers: {
      Host: "127.0.0.1:4174",
      Origin: base,
      "Content-Type": "application/json",
      Cookie: cookie,
    },
    method: p ? "POST" : "GET",
    body: p ? JSON.stringify(p) : undefined,
    dispatcher: undefined,
  });
  assert.equal(
    r.status,
    status,
    path + " " + (r.status !== status ? await r.text() : ""),
  );
  if (status !== 200) return;
  if (path === "access") return r.headers.get("set-cookie").split(";")[0];
  if (path.startsWith("calendar") || path.startsWith("file")) return r.text();
  return r.json();
}
async function login(login) {
  const before = inbox.size;
  const email = login + "@example.test";
  await api("", "login", { email });
  for (let i = 0; i < 40; i++) {
    await new Promise((r) => setTimeout(r, 30));
    const m = [...inbox.values()]
      .slice(before)
      .reverse()
      .find((m) => m.to === email && m.kind === "login");
    if (m) return api("", "access", { token: m.link.split("=")[1] });
  }
  throw Error("Sign-in email missing");
}
test("New York transitions, calendar boundaries and escaping", () => {
  assert.equal(start("2027-01-13", "10:00").hour, 10);
  assert.equal(start("2027-07-17", "10:00").toUTC().hour, 14);
  assert.throws(() => start("2027-03-14", "02:30"));
  assert.throws(() => start("2027-11-07", "01:30"));
  assert.match(
    ics({
      begins: start("2027-01-13", "10:00").toJSDate(),
      duration: 90,
      subject: "A,B",
      format: "Virtual",
    }),
    /DTEND:20270113T163000Z/,
  );
});
test("onboarding, scope, lifecycle, scheduling, files, outbox and revocation", async () => {
  const admin = await login("nalini"),
    jamie = await login("jamie"),
    sky = await login("sky"),
    maya = await login("maya");
  const state = (c) => api(c, "state");
  const doAs = (c, k, p, status) => api(c, "do/" + k, p, status);
  const run = (k, p, status) => doAs(admin, k, p, status);
  const inquiry = {
    id: randomUUID(),
    name: "Test",
    email: "test@example.org",
    message: "Subjects: English, Math",
  };
  for (let n = 0; n < 2; n++) await api("", "inquiries", inquiry);
  await drain(true);
  assert.equal((await state(admin)).inquiries.length, 1);
  assert.equal((await state(sky)).inquiries, undefined);
  await doAs(jamie, "intake", { id: inquiry.id, status: "Closed" }, 403);
  await run("intake", { id: inquiry.id, status: "Contacted" });
  assert.equal((await state(admin)).inquiries[0].status, "Contacted");
  const notifications = [...inbox.values()].filter((m) => m.kind === "inquiry");
  assert.equal(notifications.length, 1);
  assert.equal(notifications[0].to, "nalinisnerds@gmail.com");
  const initial = await state(jamie);
  const child = initial.students[0].id;
  assert.equal(initial.students.length, 1);
  assert.equal(initial.notes.length, 1);
  assert.equal(initial.feedback.length, 0);
  assert.equal((await state(sky)).feedback.length, 1);
  assert.equal((await state(maya)).resources.length, 0);
  assert.ok(!(await state(maya)).students.some((s) => s.id === child));
  assert.equal((await state(admin)).notes.length, 2);
  await doAs(jamie, "settings", {}, 403);
  const signup = {
    id: randomUUID(),
    name: "Nova",
    subjects: ["Writing"],
    duration: 60,
    format: "Virtual",
    enrolled: now().toISODate(),
    template: templates.welcome[1],
    accounts: [
      { name: "River", role: "parent", email: "river@example.test" },
      { name: "Nova", role: "student", email: "nova@example.test" },
      { name: "Sky", role: "parent", email: "sky@example.test" },
    ],
    first: {
      day: now().plus({ days: 10 }).toISODate(),
      time: "10:00",
      details: "Test room",
    },
  };
  const preview = await run("preview", signup);
  assert.match(preview.preview[0].body, /Test room/);
  assert.match(preview.preview[1].body, /working with you/);
  await run("onboard", signup);
  const count = inbox.size;
  await run("onboard", signup);
  assert.equal(inbox.size, count);
  assert.equal((await state(sky)).students.length, 2);
  assert.equal((await state(sky)).feedback.length, 1);
  for (const email of ["nova", "river"]) {
    const msg = [...inbox.values()].find(
      (m) => m.kind === "invite" && m.to === email + "@example.test",
    );
    const token = msg.link.split("=")[1];
    const c = await api("", "access", { token });
    await api("", "access", { token }, 403);
    assert.equal((await state(c)).students[0].name, "Nova");
    assert.equal((await state(c)).feedback.length, 0);
  }
  assert.ok(
    [...inbox.values()].some(
      (m) =>
        m.kind === "welcome" &&
        m.text.includes("calendar.google.com") &&
        m.text.includes("10:00 AM"),
    ),
  );
  const parentOnly = {
    ...signup,
    name: "Fin",
    id: randomUUID(),
    first: null,
    accounts: [signup.accounts[0]],
  };
  await run("onboard", parentOnly);
  assert.ok(
    [...inbox.values()].some(
      (m) => m.kind === "welcome" && m.text.includes("No appointment yet"),
    ),
  );
  const week = now().plus({ weeks: 2 }).startOf("week").toISODate();
  const slots = async () =>
    (await doAs(jamie, "slots", { week, duration: 60 })).slots;
  const openings = await slots();
  const ask = {
    student: child,
    day: week,
    time: "15:00",
    duration: 60,
    subject: "Algebra",
    format: "Virtual",
  };
  await doAs(maya, "request", ask, 404);
  await doAs(jamie, "request", ask);
  const b = (await state(jamie)).bookings.find((b) => b.subject === "Algebra");
  assert.equal(b.status, "Pending");
  await api(jamie, "calendar/" + b.id, null, 404);
  await doAs(jamie, "change", { id: b.id, status: "Confirmed" }, 403);
  await run("change", {
    id: b.id,
    status: "Confirmed",
    details: "Meet online",
  });
  assert.ok((await slots()).length < openings.length);
  await api(maya, "calendar/" + b.id, null, 404);
  assert.match(await api(sky, "calendar/" + b.id), /Meet online/);
  await run("schedule", { ...ask, time: "15:30" }, 400);
  await assert.rejects(
    tx((q) =>
      q(
        "insert into bookings(student,subject,begins,duration,format,status) values($1,'X',$2,15,'Virtual','Confirmed')",
        child,
        b.begins,
      ),
    ),
    (e) => e.code === "23P01",
  );
  await doAs(sky, "request", { ...ask, time: "17:00", replaces: b.id });
  const move = (await state(jamie)).bookings.find((r) => r.replaces);
  await run("change", { id: move.id, status: "Confirmed" });
  assert.equal(
    (await state(jamie)).bookings.find((x) => x.id === b.id).version,
    2,
  );
  await doAs(sky, "change", { id: b.id, status: "Cancelled" });
  await doAs(jamie, "request", { ...ask, time: "18:00" });
  await run("change", {
    id: (await state(jamie)).bookings.find(
      (r) => r.status === "Pending" && r.subject === "Algebra",
    ).id,
    status: "Declined",
  });
  await run("rule", { kind: "block", day: week, through: week });
  assert.ok(!(await slots()).some((x) => x.startsWith(week)));
  await run(
    "schedule",
    { ...ask, day: now().minus({ days: 1 }).toISODate() },
    400,
  );
  await tx((q) =>
    q(
      "update bookings set begins=now()-interval '4 hours' where student=$1 and status='Confirmed'",
      child,
    ),
  );
  const finished = (await state(jamie)).bookings.find(
    (r) => r.status === "Confirmed",
  );
  await run("change", { id: finished.id, status: "Completed" });
  assert.equal(
    (await state(jamie)).bookings.filter((b) => b.status === "Completed")
      .length,
    2,
  );
  const resource = {
    id: randomUUID(),
    subject: "Writing",
    topic: "Test",
    title: "Private guide",
    file: Buffer.from("%PDF-test").toString("base64"),
    filename: "guide.pdf",
    students: [child],
    by_subject: false,
  };
  await run("resource", resource);
  assert.equal(await api(sky, "file/" + resource.id), "%PDF-test");
  await api(maya, "file/" + resource.id, null, 404);
  for (const visibility of ["Private", "Family", "Parents"])
    await run("note", {
      id: randomUUID(),
      student: child,
      body: visibility,
      resource: resource.id,
      visibility,
    });
  assert.equal((await state(jamie)).notes.length, 2);
  assert.equal((await state(sky)).notes.length, 3);
  assert.equal((await state(maya)).notes.length, 0);
  await doAs(jamie, "feedback", {}, 403);
  await doAs(sky, "feedback", {
    student: signup.id,
    body: "Question",
    rating: 5,
  });
  const feedback = (await state(admin)).feedback.find(
    (f) => f.body === "Question",
  );
  await run("reply", {
    id: feedback.id,
    status: "Resolved",
    response: "Thanks",
  });
  assert.ok((await state(sky)).feedback.some((x) => x.response === "Thanks"));
  assert.equal((await state(await login("river"))).feedback.length, 0);
  await run("archive", { table: "resources", id: resource.id });
  await api(sky, "file/" + resource.id, null, 404);
  await tx((q) =>
    q(
      "insert into mail(event,kind,account,subject,body) select 'failure','feedback',id,'test','test' from accounts where role='admin'",
    ),
  );
  await drain(false);
  assert.ok(
    (await state(admin)).mail.some(
      (m) => m.status === "Failed" && m.error === "Email unavailable",
    ),
  );
  await sweep(true);
  const link = (await state(admin)).links.find(
    (l) => l.email === "jamie@example.test",
  );
  await run("revoke", { student: child, account: link.account });
  assert.equal((await state(jamie)).me, undefined);
});
test("notice, buffer, one-off hours, no-show, reminder deduplication and unknown accounts", async () => {
  const admin = await login("nalini");
  const act = (k, v, status) => api(admin, "do/" + k, v, status);
  const email = "unknown@example.test";
  await api("", "login", { email });
  const roster = await api(admin, "state");
  assert.ok(![...inbox.values()].some((m) => m.to === email));
  const child = roster.students.find((s) => s.name === "Maya");
  const day = now().plus({ weeks: 3 }).startOf("week").toISODate();
  await act("settings", {
    durations: [60],
    notice: 0,
    horizon: 30,
    buffer: 15,
  });
  await act("rule", { kind: "override", day, start: "10:00", end: "13:00" });
  const slots = async () =>
    (await act("slots", { week: day, duration: 60 })).slots.filter((t) =>
      t.startsWith(day),
    );
  assert.equal((await slots()).length, 9);
  const info = {
    student: child.id,
    day,
    time: "10:00",
    subject: "English",
    duration: 60,
    format: "Virtual",
  };
  await act("schedule", info);
  await act("schedule", { ...info, time: "11:00" }, 400);
  assert.equal((await slots()).length, 4);
  const [b] = await tx((q) =>
    q(
      "update bookings set begins=now()+interval '1 hour' where student=$1 and status='Confirmed' returning id",
      child.id,
    ),
  );
  await sweep(true);
  const count = inbox.size;
  await sweep(true);
  assert.equal(inbox.size, count);
  assert.ok(
    [...inbox.values()].some(
      (m) => m.kind === "reminder" && m.to === "maya@example.test",
    ),
  );
  await tx((q) =>
    q("update bookings set begins=now()-interval '2 hours' where id=$1", b.id),
  );
  await act("change", { id: b.id, status: "No-show" });
  const after = await api(admin, "state");
  assert.equal(
    after.bookings.filter(
      (b) => b.student === child.id && b.status === "Completed",
    ).length,
    1,
  );
  const user = after.links.find((l) => l.email === "maya@example.test");
  await assert.rejects(
    tx((q) => scoped(q, user.account, () => q("select * from mail"))),
    (e) => e.code === "42501",
  );
});
