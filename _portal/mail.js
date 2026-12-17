import { createHmac } from "node:crypto";
import { tx } from "./db.js";
import { localTime, calendar } from "./calendar.js";
export const templates = {
  login: [
    "Sign in to the Nerd Network",
    "Use this one-time link within 15 minutes. Ignore this email if you did not request it.",
  ],
  invite: [
    "Your Nerd Network invitation",
    "Welcome, {{recipient}}! Activate your account with the one-time link below within 48 hours.",
  ],
  welcome: [
    "Welcome to the Nerd Network, {{student}}! 🎉",
    `Hi {{recipient}},

Welcome to Nalini’s Nerds! I’m excited to begin working with {{learner}} and help {{pronoun}} build confidence and achieve {{possessive}} academic goals.

{{session}}

{{preparation}}
{{personal}}

Visit the portal to view sessions, request appointments and explore study resources.

I’m looking forward to working together!

Nalini
Founder, Nalini’s Nerds`,
  ],
  request: ["New booking request", "A request is waiting in Headquarters."],
  Confirmed: ["Your session is confirmed", "Your session is booked."],
  Declined: [
    "Booking request declined",
    "Please choose another available time.",
  ],
  Cancelled: ["Session cancelled", "This appointment has been cancelled."],
  Rescheduled: ["Session rescheduled", "Here are the updated details."],
  reminder: ["Upcoming tutoring session", "See you soon!"],
  update: ["A new progress update", "Sign in to read your latest update."],
  feedback: ["New private feedback", "Open the parent feedback inbox."],
  response: ["Nalini replied to your feedback", "Sign in to see the response."],
};
function testSender() {
  return /@resend\.dev/i.test(process.env.EMAIL_FROM || "");
}
export function configured() {
  return Boolean(
    process.env.RESEND_API_KEY &&
    process.env.EMAIL_FROM &&
    (!testSender() ||
      (/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(
        process.env.GMAIL_RELAY_URL,
      ) &&
        process.env.GMAIL_RELAY_SECRET?.length >= 40)),
  );
}
export const inbox = new Map();
export const portal = () => process.env.ORIGIN + "/nalinisnerds/portal/";
export function code(id) {
  return createHmac("sha256", process.env.LINK_SECRET).update(id).digest("hex");
}
export async function templateList(q) {
  return {
    ...templates,
    ...Object.fromEntries(
      (await q("select * from templates")).map((t) => [
        t.kind,
        [t.subject, t.body],
      ]),
    ),
  };
}
export function compose(template, account, student, b, extra = {}) {
  const self = account.role === "student";
  const name = student?.name?.split(" ")[0];
  const date = b && localTime(b.begins);
  const info = b
    ? [
        b.subject,
        date.toFormat("cccc, LLLL d, yyyy 'at' h:mm a ZZZZ") +
          " (America/New_York)",
        b.duration + " minutes · " + b.format,
        b.details,
      ]
        .filter(Boolean)
        .join("\n")
    : "No appointment yet. Request a first session in the portal.";
  const vars = {
    recipient: account.name.split(" ")[0],
    student: name,
    learner: self ? "you" : name,
    pronoun: self ? "you" : "them",
    possessive: self ? "your" : "their",
    session: info,
    preparation: extra.preparation,
    personal: extra.personal,
  };
  const [subject, body] = template.map((t) =>
    t.replace(/{{(\w+)}}/g, (_, key) =>
      Object.hasOwn(vars, key) ? vars[key] || "" : "",
    ),
  );
  return { subject: subject.replace(/[\r\n]/g, " "), body, info };
}
export async function queue(
  q,
  kind,
  event,
  student,
  b = null,
  only = null,
  extra = {},
) {
  const recipients = only
    ? [only]
    : ["feedback", "request"].includes(kind)
      ? await q("select * from accounts where role='admin' and active")
      : await q(
          "select a.* from accounts a join links l on l.account=a.id where student=$1 and a.active",
          student.id,
        );
  const template = extra.template || (await templateList(q))[kind];
  for (const a of recipients) {
    if (
      (extra.parents && a.role !== "parent") ||
      (!a.notifications && ["update", "response", "reminder"].includes(kind))
    )
      continue;
    const message = compose(template, a, student, b, extra);
    let body = message.body;
    if (b && kind !== "welcome") body += "\n\n" + message.info;
    if (b?.status === "Confirmed" && kind !== "request")
      body += "\n\nAdd to Google Calendar: " + calendar(b).google;
    const [row] = await q(
      "insert into mail(event,kind,student,account,booking,subject,body) values($1,$2,$3,$4,$5,$6,$7) on conflict do nothing returning id",
      event,
      kind,
      student?.id,
      a.id,
      b?.id,
      message.subject,
      body,
    );
    if (row && ["login", "invite"].includes(kind))
      await q(
        "insert into invites values($1,now()+$2::interval,false)",
        row.id,
        kind === "login" ? "15 minutes" : "48 hours",
      );
  }
}
export async function deliver(q, m, demo) {
  if (m.kind === "inquiry") m.email = "nalinisnerds@gmail.com";
  const token = ["login", "invite"].includes(m.kind);
  const link = portal() + (token ? "#access=" + m.id + "." + code(m.id) : "");
  const text = "NALINI’S NERDS ✳\n\n" + m.body + "\n\n" + link;
  const escape = (x) =>
    x
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");
  const html =
    '<div style="background:#fff7df;color:#251a17;padding:28px;font:16px/1.55 Arial"><b style="color:#ad2718;font-size:22px">Nalini’s Nerds ✳</b><p style="white-space:pre-line">' +
    escape(m.body).replace(
      /https:\/\/calendar\.google\.com\/calendar\/render\?[^\s]+/g,
      (url) => '<a href="' + url + '">Calendar event</a>',
    ) +
    '</p><a style="background:#ffe45d;padding:12px;color:#251a17" href="' +
    link +
    '">' +
    (token ? "Continue securely" : "Open portal") +
    "</a></div>";
  if (demo) {
    inbox.set(m.id, {
      to: m.email,
      subject: m.subject,
      text,
      link,
      kind: m.kind,
    });
    return "Simulated";
  }
  if (!configured()) throw Error("Email unavailable");
  // Resend's sandbox may only deliver to its owner. Never send family
  // mail to that address as a substitute for the intended recipient.
  if (testSender() && m.kind !== "inquiry") {
    const payload = JSON.stringify({
      id: m.id,
      at: Date.now(),
      to: m.email,
      subject: m.subject,
      text,
      html,
    });
    const signature = createHmac("sha256", process.env.GMAIL_RELAY_SECRET)
      .update(payload)
      .digest("base64");
    const result = await fetch(process.env.GMAIL_RELAY_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ payload, signature }),
      signal: AbortSignal.timeout(20000),
    });
    if (!result.ok || (await result.json()).id !== m.id)
      throw Error("Gmail delivery unconfirmed");
    await q(
      "update mail set provider_id=$2 where id=$1",
      m.id,
      "gmail-" + m.id,
    );
    return "Accepted";
  }
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + process.env.RESEND_API_KEY,
      "Idempotency-Key": m.id,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: process.env.EMAIL_FROM,
      to: [m.email],
      subject: m.subject,
      text,
      html,
    }),
    signal: AbortSignal.timeout(8000),
  });
  if (!r.ok) throw Error("Provider HTTP " + r.status);
  const { id } = await r.json();
  if (!id) throw Error("No provider confirmation");
  await q("update mail set provider_id=$2 where id=$1", m.id, id);
  return "Accepted";
}
export async function drain(demo) {
  for (let n = 0; n < 40; n++) {
    const more = await tx(async (q) => {
      const [m] = await q(
        `select m.*,a.email,a.active,s.active as enrolled,i.expires from mail m join accounts a on a.id=m.account left join students s on s.id=m.student left join invites i on i.mail=m.id where m.status='Queued' order by m.created,m.kind for update of m skip locked limit 1`,
      );
      if (!m) return false;
      let status = "Failed",
        error = null;
      if (!m.active || m.enrolled === false) status = "Skipped";
      else if (m.expires && m.expires <= new Date())
        error = "Link expired. Reinvite from Students.";
      else
        try {
          status = await deliver(q, m, demo);
        } catch (e) {
          error = e.message.slice(0, 120);
        }
      await q(
        "update mail set status=$2,error=$3,attempted=now() where id=$1",
        m.id,
        status,
        error,
      );
      if (m.kind === "invite" && ["Accepted", "Simulated"].includes(status)) {
        await q(
          "update mail set status='Skipped' where kind='invite' and account=$1 and student=$2 and status='Failed' and created<$3",
          m.account,
          m.student,
          m.created,
        );
      }
      if (m.student && ["invite", "welcome"].includes(m.kind))
        await q(
          `update students set onboarded=not exists(select from mail where student=$1 and kind in ('invite','welcome') and status not in ('Accepted','Simulated','Skipped')) where id=$1`,
          m.student,
        );
      return true;
    });
    if (!more) break;
  }
}
export async function sweep(demo) {
  await tx(async (q) => {
    await q("delete from sessions where expires<now()");
    await q(
      "delete from mail where created<now()-interval '90 days' and status!='Queued'",
    );
    for (const b of await q(
      "select b.* from bookings b join students s on s.id=b.student where s.active and status='Confirmed' and begins>now() and begins<=now()+interval '24 hours'",
    )) {
      await queue(
        q,
        "reminder",
        "reminder:" + b.id + ":" + b.version,
        { id: b.student },
        b,
      );
    }
  });
  await drain(demo);
}
