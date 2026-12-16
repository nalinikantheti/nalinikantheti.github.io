import { z } from "zod";
import { randomUUID } from "node:crypto";
import { scoped } from "./db.js";
import { queue, compose, templateList, templates, configured } from "./mail.js";
import {
  availability,
  calendar,
  localTime,
  now,
  start,
  fail,
} from "./calendar.js";
const id = z.uuid(),
  optional = id
    .or(z.literal(""))
    .nullish()
    .transform((x) => x || null);
const str = z.string().trim().max(4000).default(""),
  name = z
    .string()
    .trim()
    .min(1)
    .max(120)
    .regex(/^[^\r\n]+$/);
const email = z.email().max(254).toLowerCase(),
  date = z.iso.date(),
  time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const duration = z.number().int().min(15).max(240),
  format = z.enum(["Virtual", "In person"]);
const safeLink = z
  .url({ protocol: /^https$/ })
  .max(1500)
  .or(z.literal(""))
  .default("");
const account = z.object({ email, name, role: z.enum(["parent", "student"]) });
const profile = z.object({
  name,
  grade: str,
  goals: str,
  subjects: z.array(name).min(1).max(20),
  duration,
  format,
  enrolled: date,
});
const add = profile.extend({
  id,
  accounts: z.array(account).min(1).max(8),
  first: z.object({ day: date, time, details: str }).nullable(),
  personal: str,
  preparation: str,
  template: z.string().trim().min(1).max(8000),
});
const slot = z.object({
  day: date,
  time,
  duration,
  subject: name,
  format,
  note: str,
});
const range = z.object({
  kind: z.enum(["weekly", "override", "block"]),
  weekday: z.number().int().min(1).max(7).optional(),
  day: date.optional(),
  through: date.optional(),
  start: time.optional(),
  end: time.optional(),
});
const validBody = z.string().trim().min(1).max(5000);
export async function state(q, a, demo) {
  const admin = a.role === "admin";
  const [settings] = await q("select * from settings");
  const data = await scoped(q, a.id, async () => {
    const students = await q("select * from students order by name");
    const bookings = await q(
      "select id,student,subject,begins,duration,format,details,note,status,version,updated,replaces from bookings order by begins",
    );
    for (const b of bookings)
      if (b.status === "Confirmed") b.google = calendar(b).google;
    const notes = await q("select * from notes order by updated desc");
    const feedback = await q("select * from feedback order by updated desc");
    const resources = await q(
      "select r.*,f.filename from resources r left join files f on r.id=f.resource order by created desc",
    );
    if (!admin)
      for (const r of resources)
        r.students = r.students.filter((x) => students.some((s) => s.id === x));
    return { students, bookings, notes, feedback, resources };
  });
  if (admin)
    Object.assign(data, {
      inquiries: await q("select * from inquiries order by created desc"),
      links: await q(
        "select l.*,a.email,a.name,a.role,a.active from links l join accounts a on a.id=l.account",
      ),
      availability: await q(
        "select * from availability order by weekday,day,start_time",
      ),
      mail: await q(
        "select m.id,m.kind,m.status,m.error,m.created,case when m.kind='inquiry' then 'nalinisnerds@gmail.com' else a.email end as email from mail m join accounts a on a.id=m.account where m.kind!='login' order by created desc limit 150",
      ),
      templates: await templateList(q),
    });
  return {
    ...data,
    settings,
    me: a,
    demo,
    email: demo ? "Simulated" : configured() ? "Configured" : "Unavailable",
    today: now().toISODate(),
    monday: now().startOf("week").toISODate(),
  };
}
async function link(q, s, contact) {
  const [previous] = await q(
    "select * from accounts where email=$1",
    contact.email,
  );
  if (previous && (previous.role !== contact.role || !previous.active))
    fail("Email already has a different role or is revoked.");
  const a =
    previous ||
    (
      await q(
        "insert into accounts(email,name,role) values($1,$2,$3) returning *",
        contact.email,
        contact.name,
        contact.role,
      )
    )[0];
  if (
    previous &&
    a.role === "student" &&
    (await q("select from links where account=$1", a.id)).length
  )
    fail("This student account is already linked.");
  await q("insert into links values($1,$2)", s.id, a.id);
  await queue(q, "invite", "invite:" + randomUUID(), s, null, a);
  return a;
}
async function insert(q, s, b, status) {
  const x = start(b.day, b.time);
  if (x <= now()) fail("Select a future date.");
  const [cfg] = await q("select * from settings");
  if (!cfg.durations.includes(b.duration)) fail("Duration is unavailable.");
  if (status === "Pending") {
    if (!(await availability(q, b.day, b.duration)).includes(x.toUTC().toISO()))
      fail("That time is unavailable.");
  } else await free(q, x, b.duration);
  return (
    await q(
      "insert into bookings(student,subject,begins,duration,format,details,note,status) values($1,$2,$3,$4,$5,$6,$7,$8) returning *",
      s.id,
      b.subject,
      x.toJSDate(),
      b.duration,
      b.format,
      b.details || "",
      b.note || "",
      status,
    )
  )[0];
}
async function free(q, x, d, except = null) {
  const rows = await q(
    `select from bookings,settings where status in ('Confirmed','Completed','No-show') and id is distinct from $3::uuid and busy && tstzrange($1::timestamptz-make_interval(mins=>buffer),$1::timestamptz+make_interval(mins=>buffer+$2),'[)')`,
    x.toJSDate(),
    d,
    except,
  );
  if (rows.length)
    fail("That appointment or its buffer overlaps another session.");
}
export async function act(q, a, action, p) {
  const admin = a.role === "admin";
  const requireAdmin = () => {
    if (!admin) fail("Administrator only", 403);
  };
  const read = async (table, key) => {
    const [row] = await scoped(q, a.id, () =>
      q("select * from " + table + " where id=$1", id.parse(key)),
    );
    if (!row) fail("Record unavailable", 404);
    return row;
  };
  const student = async (key) => {
    const s = await read("students", key);
    if (!s.active) fail("Student archived.");
    return s;
  };
  const related = async (s, b) => {
    if (b && (await read("bookings", b)).student !== s.id)
      fail("Session mismatch");
  };
  if (action === "preferences") {
    await q(
      "update accounts set notifications=$1 where id=$2",
      z.boolean().parse(p.enabled),
      a.id,
    );
    return;
  }
  if (action === "slots")
    return {
      slots: await availability(
        q,
        date.parse(p.week),
        duration.parse(p.duration),
      ),
    };
  if (action === "feedback") {
    if (a.role !== "parent") fail("Parents only", 403);
    const f = z
      .object({
        student: id,
        booking: optional,
        category: str,
        rating: z.number().int().min(1).max(5).nullable(),
        body: validBody,
      })
      .parse(p);
    const s = await student(f.student);
    await related(s, f.booking);
    const [r] = await q(
      "insert into feedback(student,author,category,rating,body,booking) values($1,$2,$3,$4,$5,$6) returning id",
      s.id,
      a.id,
      f.category,
      f.rating,
      f.body,
      f.booking,
    );
    await queue(q, "feedback", r.id, s);
    return;
  }
  if (
    [
      "request",
      "change",
      "onboard",
      "schedule",
      "settings",
      "rule",
      "removeRule",
    ].includes(action)
  )
    await q("select pg_advisory_xact_lock(140327)");
  if (action === "request" || action === "schedule") {
    const s = await student(p.student);
    if (action === "schedule") requireAdmin();
    const b = await insert(
      q,
      s,
      { ...slot.parse(p), details: admin ? str.parse(p.details) : "" },
      admin ? "Confirmed" : "Pending",
    );
    if (p.replaces && !admin) {
      const original = await read("bookings", p.replaces);
      if (
        original.student !== s.id ||
        original.status !== "Confirmed" ||
        original.begins <= new Date()
      )
        fail("This appointment cannot be moved.");
      await q("update bookings set replaces=$1 where id=$2", original.id, b.id);
    }
    await queue(q, admin ? "Confirmed" : "request", b.id, s, b);
    return;
  }
  if (action === "change") {
    const b = await read("bookings", p.id),
      s = await student(b.student);
    const target = z
      .enum([
        "Confirmed",
        "Cancelled",
        "Completed",
        "No-show",
        "Declined",
        "Rescheduled",
      ])
      .parse(p.status);
    if (!admin && target !== "Cancelled") fail("Administrator only", 403);
    if (!["Pending", "Confirmed"].includes(b.status))
      fail("This session is closed.");
    if (target === "Rescheduled" && b.status !== "Confirmed")
      fail("Confirm the request first.");
    if (["Confirmed", "Declined"].includes(target) && b.status !== "Pending")
      fail("Already reviewed.");
    if (["Completed", "No-show"].includes(target)) {
      if (
        b.status !== "Confirmed" ||
        localTime(b.begins).plus({ minutes: b.duration }) > now()
      )
        fail("Only finished sessions can be marked.");
    } else if (!admin && localTime(b.begins) <= now())
      fail("Contact your tutor for past sessions.");
    const x =
      target === "Rescheduled"
        ? start(date.parse(p.day), time.parse(p.time))
        : localTime(b.begins);
    if (["Confirmed", "Rescheduled"].includes(target)) {
      if (x <= now()) fail("Choose a future appointment.");
      await free(q, x, b.duration, b.id);
      if (
        target === "Confirmed" &&
        !(await availability(q, x.toISODate(), b.duration)).includes(
          x.toUTC().toISO(),
        )
      ) {
        if (p.override !== true)
          fail(
            "Outside current availability. Check override to approve manually.",
          );
      }
    }
    if (b.replaces && target === "Confirmed") {
      const original = await read("bookings", b.replaces);
      if (original.status !== "Confirmed" || original.begins <= new Date())
        fail("The original appointment is no longer upcoming.");
      await q(
        "update bookings set status='Cancelled',version=version+1 where id=$1",
        b.id,
      );
      const [moved] = await q(
        "update bookings set subject=$1,begins=$2,duration=$3,format=$4,note=$5,details=$6,version=version+1 where id=$7 returning *",
        b.subject,
        b.begins,
        b.duration,
        b.format,
        b.note,
        str.parse(p.details) || original.details,
        original.id,
      );
      await q(
        "update mail set status='Skipped' where booking=any($1) and status in ('Queued','Failed') and kind!='welcome'",
        [original.id, b.id],
      );
      await queue(
        q,
        "Rescheduled",
        original.id + ":" + moved.version,
        s,
        moved,
      );
      return;
    }
    if (b.status === "Confirmed")
      await q(
        "update bookings set status='Cancelled' where replaces=$1 and status='Pending'",
        b.id,
      );
    const [updated] = await q(
      "update bookings set status=$1,begins=$2,details=$3,version=version+1 where id=$4 returning *",
      target === "Rescheduled" ? "Confirmed" : target,
      x.toJSDate(),
      admin ? str.parse(p.details ?? b.details) : b.details,
      b.id,
    );
    await q(
      "update mail set status='Skipped' where booking=$1 and status in ('Queued','Failed') and kind!='welcome'",
      b.id,
    );
    if (!["Completed", "No-show"].includes(target)) {
      const event = b.id + ":" + updated.version;
      await queue(q, target, event, s, updated);
      if (!admin)
        for (const owner of await q(
          "select * from accounts where role='admin' and active",
        ))
          await queue(q, target, event, s, updated, owner);
    }
    return;
  }
  requireAdmin();
  switch (action) {
    case "intake":
      await q(
        "update inquiries set status=$1 where id=$2",
        z.enum(["New", "Contacted", "Closed"]).parse(p.status),
        z.uuid().parse(p.id),
      );
      return;
    case "preview":
    case "onboard": {
      const d = add.parse(p);
      if (
        new Set(d.accounts.map((a) => a.email)).size !== d.accounts.length ||
        d.accounts.filter((a) => a.role === "student").length > 1
      )
        fail("Use distinct guardian and student addresses.");
      const template = [(await templateList(q)).welcome[0], d.template];
      if ((await q("select from students where id=$1", d.id)).length) return;
      if (!d.template.includes("{{session}}"))
        fail(
          "Keep {{session}} in the welcome template for appointment details.",
        );
      if (action === "preview") {
        const b = d.first
          ? {
              ...d,
              ...d.first,
              subject: d.subjects[0],
              begins: start(d.first.day, d.first.time).toJSDate(),
            }
          : null;
        const preview = [];
        for (const c of d.accounts) {
          const [existing] = await q(
            "select name,role from accounts where email=$1",
            c.email,
          );
          preview.push({
            ...compose(template, existing || c, d, b, d),
            email: c.email,
            existing: !!existing,
          });
        }
        return { preview };
      }
      await q(
        "insert into students(id,name,grade,goals,subjects,duration,format,enrolled) values($1,$2,$3,$4,$5,$6,$7,$8)",
        d.id,
        d.name,
        d.grade,
        d.goals,
        d.subjects,
        d.duration,
        d.format,
        d.enrolled,
      );
      const b = d.first
        ? await insert(
            q,
            d,
            { ...d, ...d.first, subject: d.subjects[0] },
            "Confirmed",
          )
        : null;
      for (const c of d.accounts) {
        const recipient = await link(q, d, c);
        await queue(q, "welcome", "welcome:" + d.id, d, b, recipient, {
          ...d,
          template,
        });
      }
      break;
    }
    case "student": {
      const d = profile.parse(p);
      await q(
        "update students set name=$1,grade=$2,goals=$3,subjects=$4,duration=$5,format=$6,enrolled=$7 where id=$8",
        d.name,
        d.grade,
        d.goals,
        d.subjects,
        d.duration,
        d.format,
        d.enrolled,
        id.parse(p.id),
      );
      break;
    }
    case "link": {
      const s = await student(p.student),
        c = account.parse(p);
      if (
        c.role === "student" &&
        (
          await q(
            "select from accounts join links on account=id where student=$1 and role='student'",
            s.id,
          )
        ).length
      )
        fail("Remove the old student link first.");
      await link(q, s, c);
      await q("update students set onboarded=false where id=$1", s.id);
      break;
    }
    case "unlink":
    case "revoke":
    case "reinvite": {
      const [user] = await q(
        "select a.* from accounts a join links l on a.id=l.account where l.student=$1 and a.id=$2",
        id.parse(p.student),
        id.parse(p.account),
      );
      if (!user) fail("Unknown account");
      if (action === "reinvite") {
        if (!user.active) fail("Account revoked");
        await queue(
          q,
          "invite",
          randomUUID(),
          await student(p.student),
          null,
          user,
        );
        break;
      }
      if (action === "unlink") {
        await q(
          "delete from links where student=$1 and account=$2",
          p.student,
          user.id,
        );
      } else await q("update accounts set active=false where id=$1", user.id);
      await q("delete from sessions where account=$1", user.id);
      await q(
        "update mail set status='Skipped' where account=$1 and (student=$2 or $3) and status in ('Queued','Failed')",
        user.id,
        p.student,
        action === "revoke",
      );
      await q(
        "delete from invites where mail in(select id from mail where account=$1)",
        user.id,
      );
      break;
    }
    case "archiveStudent":
    case "deleteStudent": {
      const key = id.parse(p.id);
      if (
        (
          await q(
            "select from bookings where student=$1 and status in ('Pending','Confirmed')",
            key,
          )
        ).length
      )
        fail("Close pending and confirmed sessions first.");
      if (action === "archiveStudent") {
        await q("update students set active=not active where id=$1", key);
        await q(
          "delete from sessions where account in (select account from links where student=$1)",
          key,
        );
        await q(
          "delete from invites where mail in (select id from mail where student=$1)",
          key,
        );
      } else {
        await q("update resources set students=array_remove(students,$1)", key);
        await q("delete from students where id=$1", key);
        await q(
          "delete from accounts where role!='admin' and not exists(select from links where account=accounts.id)",
        );
      }
      break;
    }
    case "rule": {
      const d = range.parse(p);
      if (
        (d.kind === "weekly" ? !d.weekday : !d.day) ||
        (d.kind === "block"
          ? !d.through || d.through < d.day
          : !d.start || !d.end || d.start >= d.end)
      )
        fail("Check dates and hours.");
      await q(
        "insert into availability(kind,weekday,day,through,start_time,end_time) values($1,$2,$3,$4,$5,$6)",
        d.kind,
        d.weekday,
        d.day,
        d.through,
        d.start,
        d.end,
      );
      break;
    }
    case "removeRule":
      await q("delete from availability where id=$1", id.parse(p.id));
      break;
    case "settings": {
      const d = z
        .object({
          durations: z.array(duration).min(1).max(12),
          buffer: z.number().int().min(0).max(240),
          notice: z.number().int().min(0).max(720),
          horizon: z.number().int().min(1).max(365),
        })
        .parse(p);
      await q(
        "update settings set durations=$1,buffer=$2,notice=$3,horizon=$4",
        [...new Set(d.durations)],
        d.buffer,
        d.notice,
        d.horizon,
      );
      break;
    }
    case "note": {
      const d = z
        .object({
          id,
          student: id,
          booking: optional,
          title: str,
          body: validBody,
          visibility: z.enum(["Private", "Family", "Parents"]),
          resource: optional,
        })
        .parse(p);
      const s = await student(d.student);
      await related(s, d.booking);
      if (
        d.resource &&
        !(
          await q(
            "select from resources where id=$1 and not archived and ($2=any(students) or (by_subject and subject=any($3)))",
            d.resource,
            s.id,
            s.subjects,
          )
        ).length
      )
        fail("Assign that resource to this student first.");
      const [row] = await q(
        "insert into notes(id,student,booking,title,body,visibility,resource) values($1,$2,$3,$4,$5,$6,$7) on conflict(id) do update set booking=$3,title=$4,body=$5,visibility=$6,resource=$7,updated=now() where notes.student=$2 returning *",
        d.id,
        s.id,
        d.booking,
        d.title,
        d.body,
        d.visibility,
        d.resource,
      );
      if (!row) fail("Choose the original student.");
      if (!row.archived && d.visibility !== "Private")
        await queue(q, "update", randomUUID(), s, null, null, {
          parents: d.visibility === "Parents",
        });
      break;
    }
    case "reply": {
      const f = await read("feedback", p.id),
        response = str.parse(p.response);
      await q(
        "update feedback set status=$1,response=$2,updated=now() where id=$3",
        z.enum(["New", "Reviewed", "Resolved", "Archived"]).parse(p.status),
        response,
        f.id,
      );
      if (response && response !== f.response)
        await queue(
          q,
          "response",
          randomUUID(),
          { id: f.student },
          null,
          await read("accounts", f.author),
        );
      break;
    }
    case "resource": {
      const d = z
        .object({
          id,
          title: name,
          subject: name,
          topic: str,
          students: z.array(id),
          by_subject: z.boolean(),
          url: safeLink,
        })
        .parse(p);
      const file =
        p.file && Buffer.from(z.string().max(11200000).parse(p.file), "base64");
      if (
        file &&
        (file.length > 8388608 || file.subarray(0, 5).toString() !== "%PDF-")
      )
        fail("Use a PDF up to 8 MB.");
      if (
        d.students.length &&
        (await q("select id from students where id=any($1)", d.students))
          .length !== d.students.length
      )
        fail("Choose valid student assignments.");
      if (
        !file &&
        !d.url &&
        !(await q("select from files where resource=$1", d.id)).length
      )
        fail("Add a PDF or HTTPS link.");
      await q(
        "insert into resources(id,title,subject,topic,students,by_subject,url) values($1,$2,$3,$4,$5,$6,$7) on conflict(id) do update set title=$2,subject=$3,topic=$4,students=$5,by_subject=$6,url=$7",
        d.id,
        d.title,
        d.subject,
        d.topic,
        d.students,
        d.by_subject,
        d.url,
      );
      if (file)
        await q(
          "insert into files values($1,$2,$3) on conflict(resource) do update set filename=$2,bytes=$3",
          d.id,
          name.parse(p.filename),
          file,
        );
      break;
    }
    case "archive":
    case "delete": {
      const table = z.enum(["resources", "notes", "feedback"]).parse(p.table);
      if (action === "archive" && table === "feedback")
        fail("Use feedback status instead.");
      if (action === "archive")
        await q(
          "update " + table + " set archived=not archived where id=$1",
          id.parse(p.id),
        );
      else await q("delete from " + table + " where id=$1", id.parse(p.id));
      break;
    }
    case "template": {
      if (!Object.hasOwn(templates, p.kind)) fail("Unknown template");
      if (p.kind === "welcome" && !p.body?.includes("{{session}}"))
        fail("Keep {{session}} in the welcome template.");
      await q(
        "insert into templates values($1,$2,$3) on conflict(kind) do update set subject=$2,body=$3",
        p.kind,
        name.parse(p.subject),
        validBody.parse(p.body),
      );
      break;
    }
    case "retry":
      await q(
        "update mail set status='Queued' where id=$1 and status='Failed' and kind!='login'",
        id.parse(p.id),
      );
      break;
    default:
      fail("Unknown operation");
  }
}
