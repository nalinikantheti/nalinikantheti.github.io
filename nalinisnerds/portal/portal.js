const $ = (s) => document.querySelector(s);
const app = $("#app"),
  modal = $("dialog");
const h = (x) =>
  String(x ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const brand = '<a class="brand" href="../">Nalini’s Nerds ✱</a>';
const zone = "America/New_York";
const fmt = (value, opts) =>
  new Date(value).toLocaleString("en-US", { timeZone: zone, ...opts });
const day = (v) => fmt(v, { weekday: "short", month: "short", day: "numeric" });
const hour = (v) => fmt(v, { hour: "numeric", minute: "2-digit" });
const iso = (v) =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: zone }).format(new Date(v));
const time = (v) =>
  new Intl.DateTimeFormat("en-GB", {
    timeZone: zone,
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(v));
const plus = (d, n) =>
  new Date(+new Date(d + "T12:00Z") + 86400000 * n).toISOString().slice(0, 10);
const range = (b) =>
  hour(b.begins) +
  " – " +
  hour(+new Date(b.begins) + 60000 * b.duration) +
  " ET";
const btn = (action, title, cls = "") =>
  `<button type="button" class="${cls}" data-action="${h(action)}">${h(title)}</button>`;
const primary = (a, t) => btn(a, t, "primary");
const empty = (t) => `<p class="empty">${h(t)}</p>`;
const tag = (t) => `<span class="tag">${h(t)}</span>`;
const head = (title, extra = "") =>
  `<div class="row"><h2>${h(title)}</h2><div class="actions">${extra}</div></div>`;
const wrap = (title, body) => `<section>${head(title)}${body}</section>`;
const split = (x) =>
  x
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean);
const find = (k, id) => d[k].find((x) => x.id === id);
const who = (id) => find("students", id)?.name || "Archived";
const assigned = (r, s) =>
  s &&
  (r.students.includes(s.id) ||
    (r.by_subject && s.subjects.includes(r.subject)));
const categories = [
  "SAT & PSAT",
  "ACT",
  "GRE",
  "Chemistry",
  "High School Mathematics",
  "English",
  "College Essays",
  "General Study Skills",
];
const upcoming = (b) =>
  b.status === "Confirmed" && new Date(b.begins) > new Date();
const past = (b) => Date.now() >= +new Date(b.begins) + 60000 * b.duration;
const hrs = (list) =>
  +(list.reduce((sum, b) => sum + b.duration, 0) / 60).toFixed(2);
const stats = (arr) =>
  '<div class="stats">' +
  arr.map(([n, t]) => `<div><strong>${n}</strong>${h(t)}</div>`).join("") +
  "</div>";
const navAdmin = {
  home: "Overview",
  intake: "Student Requests",
  hours: "Calendar & Availability",
  students: "Students",
  requests: "Booking Requests",
  library: "Nerd Library",
  notes: "Notes & Updates",
  feedback: "Parent Feedback",
  templates: "Email Templates",
  settings: "Settings",
};
const navFamily = {
  home: "Home",
  book: "Book a Session",
  sessions: "My Sessions",
  library: "Nerd Library",
  notes: "Updates",
  profile: "Profile",
};
const icons = {
  home: "M3 10L12 3 21 10V21H15V14H9V21H3Z",
  hours: "M3 5H21V21H3ZM3 10H21M7 2V7M17 2V7",
  students:
    "M3 21Q3 14 10 14T17 21M10 3A4 4 0 1 0 10 11A4 4 0 1 0 10 3M16 6Q23 10 17 13M18 15Q22 16 22 21",
  requests: "M6 3H18V21H6ZM9 8H15M9 12H14M9 16H12",
  library: "M12 6Q7 3 2 5V19Q7 17 12 20Q17 17 22 19V5Q17 3 12 6V20",
  notes: "M3 21L9 19 21 7 17 3 5 15ZM14 6L18 10",
  feedback: "M3 4H21V17H10L4 21V17H3ZM8 9H16M8 13H13",
  templates: "M2 5H22V19H2ZM2 5L12 13 22 5",
  settings: "M4 6H20M4 12H20M4 18H20M9 4V8M15 10V14M8 16V20",
  profile: "M4 21Q4 14 12 14T20 21M12 3A4 4 0 1 0 12 11A4 4 0 1 0 12 3",
};
icons.sessions = icons.requests;
icons.book = icons.hours;
const icon = (k) =>
  `<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${icons[k]}"/></svg>`;
let d,
  admin,
  child,
  tab = "home",
  week,
  length,
  timer,
  accessToken,
  submitter;
const api = async (path, body) => {
  const res = await fetch(
    "/api/" + path,
    body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : { cache: "no-store" },
  );
  if (res.status === 401) {
    location.reload();
    throw Error("Sign in again.");
  }
  if (!res.headers.get("content-type")?.includes("application/json"))
    throw Error("Portal service unavailable. Please contact Nalini.");
  const json = await res.json();
  if (!res.ok) throw Error(json.error || "Please try again.");
  return json;
};
const post = (name, p) => api("do/" + name, p);
function notify(msg) {
  clearTimeout(timer);
  $("#toast").textContent = msg;
  timer = setTimeout(() => ($("#toast").textContent = ""), 5500);
}
function error(e) {
  if (modal.open) {
    const box = $("dialog [role=alert]");
    box.textContent = e.message;
    box.scrollIntoView({ block: "nearest" });
  } else notify(e.message);
}
function field(
  key,
  label,
  value = "",
  type = "text",
  required = false,
  attrs = "",
) {
  const props = `name="${key}" ${required ? "required" : ""} ${attrs}`;
  const el =
    type === "area"
      ? `<textarea rows="4" ${props}>${h(value)}</textarea>`
      : type === "check"
        ? `<input type="checkbox" ${props} ${value ? "checked" : ""}>`
        : Array.isArray(type)
          ? `<select ${props}>${type
              .map((opt) => {
                const [v, t] = Array.isArray(opt) ? opt : [opt, opt];
                return `<option value="${h(v)}" ${String(value) === String(v) ? "selected" : ""}>${h(t)}</option>`;
              })
              .join("")}</select>`
          : `<input type="${type}" ${props} value="${h(value)}">`;
  return `<label>${type === "check" ? el + " " + h(label) : h(label) + el}</label>`;
}
const required = (k, t, v = "", type = "text", attrs = "") =>
  field(k, t, v, type, true, attrs);
const check = (k, t, v = false) => field(k, t, v, "check");
const chooseStudent = (key = "student", value = child?.id) =>
  required(
    key,
    "Student",
    value,
    d.students.filter((s) => s.active).map((s) => [s.id, s.name]),
  );
const duration = (v) =>
  required("duration", "Minutes", v, d.settings.durations);
const mode = (v) => required("format", "Format", v, ["Virtual", "In person"]);
const whenFields = (b) =>
  '<div class="two">' +
  required("day", "Date", b ? iso(b.begins) : "", "date") +
  required("time", "Time · Eastern", b ? time(b.begins) : "", "time") +
  "</div>";
function dialog(title, content, submit = "", fn = null) {
  submitter = fn;
  modal.innerHTML = `<div class="row"><h2 id="dialog-title">${h(title)}</h2>${btn("close", "Close ×")}</div><form>${content}<div role="alert"></div>${submit ? `<button class="primary">${h(submit)}</button>` : ""}</form>`;
  if (!modal.open) modal.showModal();
  modal.scrollTop = 0;
}
async function change(name, p, message = "Saved") {
  await post(name, p);
  modal.close();
  await refresh();
  notify(message);
}
async function refresh() {
  d = await api("state");
  if (!d.me) {
    login();
    return;
  }
  admin = d.me.role === "admin";
  child =
    d.students.find((s) => s.id === child?.id) ||
    d.students.find((s) => s.active) ||
    d.students[0];
  week ??= d.monday;
  if (!d.settings.durations.includes(length))
    length = d.settings.durations.includes(child?.duration)
      ? child.duration
      : d.settings.durations[0];
  render();
}
function login() {
  app.innerHTML = `<main class="login">${brand}<div class="welcome"><small>Student &amp; Parent Portal</small><h1>The Nerd Network.</h1><img src="../book.svg" alt=""></div>
 ${accessToken ? primary("access", "Continue to my account →") + " " + btn("fresh", "Request another link") : `<p>Invited families and tutors only. Enter the email address on your invitation.</p><form id="login">${required("email", "Email address", "", "email")}<details><summary>Tutor sign-in</summary><label>Administrator password<input name="password" type="password" autocomplete="current-password"></label></details><button class="primary">Send sign-in link ↗</button></form>`}
 ${!d.email ? empty("Email sign-in unavailable. Contact Nalini for help.") : ""}
 ${d.demo ? '<aside><small>Local demo · Fictional data only</small><div class="actions">' + ["Nalini", "Jamie", "Sky", "Maya", "Reese"].map((n) => btn("demo:" + n.toLowerCase(), n)).join("") + "</div><p>Nalini is the tutor. Jamie and Maya are students. Sky and Reese are their respective guardians.</p>" + btn("inbox", "Test inbox") + "</aside>" : ""}</main>`;
}
async function signIn(email, password) {
  await api("login", { email, password });
  if (d.demo) {
    for (let attempts = 0; attempts < 10; attempts++) {
      await new Promise((r) => setTimeout(r, 120));
      const mail = (await api("demo")).messages.find(
        (x) => x.kind === "login" && x.to === email,
      );
      if (mail) {
        await api("access", { token: mail.link.split("=")[1] });
        return refresh();
      }
    }
  }
  notify("If this account is active, check your inbox for a one-time link.");
}
function render() {
  const menu = admin
    ? navAdmin
    : {
        ...navFamily,
        ...(d.me.role === "parent" ? { feedback: "Feedback" } : {}),
      };
  if (!menu[tab]) tab = "home";
  const title =
    tab === "home"
      ? admin
        ? "Welcome back, " + d.me.name + "!"
        : "Hey, " + d.me.name + "!"
      : menu[tab];
  app.innerHTML = `<aside class="rail">${brand}<small>${admin ? "Nalini’s Headquarters" : "Student & Parent Portal"}</small><select aria-label="Portal navigation" name="mobilePage">${Object.entries(
    menu,
  )
    .map(
      ([k, v]) =>
        `<option value="${k}" ${tab === k ? "selected" : ""}>${h(v)}</option>`,
    )
    .join("")}</select><nav>${Object.entries(menu)
    .map(
      ([k, v]) =>
        `<button data-action="nav:${k}" ${tab === k ? 'aria-current="page"' : ""}>${icon(k === "intake" ? "students" : k)}${v}</button>`,
    )
    .join("")}</nav><img src="../book.svg" alt=""></aside>
 <main><header class="row"><small>${day(d.today + "T12:00Z")} · Eastern time</small><div class="actions">${d.demo ? btn("inbox", "Demo inbox") : ""}${btn("logout", "Sign out")}</div></header>
 ${d.email === "Unavailable" ? empty("Email notifications unavailable. Check the portal for updates.") : ""}
 ${!admin && d.students.length > 1 ? chooseStudent("child") : ""}
 <h1>${h(title)}<span aria-hidden="true"> ✱</span></h1>
 <div id="page"></div></main>`;
  if (!admin && d.students.length > 1) $("[name=child]").value = child.id;
  if (!admin && !child && tab !== "profile") {
    $("#page").innerHTML = empty("No active profile. Contact Nalini.");
    return;
  }
  const pages = {
    home: admin ? overview : family,
    intake,
    book: booking,
    hours: hours,
    requests: requests,
    students: roster,
    library,
    notes,
    feedback,
    templates,
    settings,
    profile: settings,
    sessions: () => history(forChild("bookings")),
  };
  $("#page").innerHTML = pages[tab]();
  if (tab === "book") loadSlots().catch(error);
}
const forChild = (k) => d[k].filter((r) => r.student === child?.id);
function appointment(b) {
  const canChange = ["Confirmed", "Pending"].includes(b.status);
  return `<article class="line"><div><small>${day(b.begins)} · ${range(b)}${b.replaces ? " · Change request" : ""}</small><b>${admin ? h(who(b.student)) + " · " : ""}${h(b.subject)}</b><p>${b.duration} min · ${b.format} · ${tag(b.status)}</p></div><div class="actions">${admin && b.status === "Pending" ? primary("review:" + b.id, "Review") : btn("details:" + b.id, "Details ↗")}${admin && canChange && past(b) && b.status === "Confirmed" ? btn("mark:" + b.id, "Mark outcome") : ""}</div></article>`;
}
const appointments = (rows, msg) =>
  rows.map(appointment).join("") || empty(msg);
function history(rows) {
  return (
    wrap(
      "Upcoming",
      appointments(rows.filter(upcoming), "No upcoming appointments."),
    ) +
    wrap(
      "Pending",
      appointments(
        rows.filter((b) => b.status === "Pending"),
        "No pending requests.",
      ),
    ) +
    wrap(
      "Session history",
      appointments(
        rows.filter((b) => !upcoming(b) && b.status !== "Pending").reverse(),
        "No previous sessions.",
      ),
    )
  );
}
const calendarLinks = (b) =>
  `<div class="actions"><a class="primary" href="${h(b.google)}" target="_blank" rel="noreferrer">Google Calendar ↗</a><a href="/api/calendar/${b.id}">Apple / Outlook (.ics)</a></div>`;
const details = (b) =>
  `<h3>${h(b.subject)}</h3><p>${day(b.begins)} · ${range(b)}<br>${b.duration} min · ${b.format} · ${tag(b.status)}</p><p>${/^https:\/\/[^\s]+$/i.test(b.details) ? `<a href="${h(b.details)}" target="_blank" rel="noreferrer">Join session ↗</a>` : h(b.details)}</p>`;
function family() {
  const rows = forChild("bookings"),
    next = rows.find(upcoming),
    done = rows.filter((b) => b.status === "Completed"),
    pending = rows.filter((x) => x.status === "Pending");
  const latest = forChild("notes")[0];
  return `<div class="feature"><div><small>Next confirmed session · ${h(child.name)}</small>${next ? details(next) + calendarLinks(next) : "<h2>Ready to nerd out?</h2><p>No confirmed sessions yet.</p>"}</div>${next ? `<div class="date">${fmt(next.begins, { month: "short" })}<b>${fmt(next.begins, { day: "numeric" })}</b></div>` : '<img src="../atom.svg" alt="">'}</div>
 <div class="row shortcuts">${primary("nav:book", "Book a Session ↗")}${btn("nav:sessions", pending.length + " pending · My Sessions →")}</div>
 <div class="columns"><section>${head("Latest update", btn("nav:notes", "View all"))}${latest ? noteCard(latest) : empty("Your tutor’s updates will appear here.")}</section>
 <section>${head("Your progress")}${stats([
   [done.length, "Completed sessions"],
   [hrs(done), "Tutoring hours"],
 ])}</section></div>`;
}
function intake() {
  return (
    d.inquiries
      .map(
        (x) =>
          `<section><div class="row"><div><small>${h(x.status)} · ${day(x.created)}</small><h2>${h(x.name)}</h2>${h(x.email)}</div>${btn("intake:" + x.id, "Review →")}</div></section>`,
      )
      .join("") || empty("New tutoring inquiries will appear here.")
  );
}
function overview() {
  const pending = d.bookings.filter((b) => b.status === "Pending"),
    up = d.bookings.filter(upcoming);
  const scheduled = d.bookings.filter(
    (b) =>
      ["Confirmed", "Completed"].includes(b.status) &&
      iso(b.begins) >= d.monday &&
      iso(b.begins) < plus(d.monday, 7),
  );
  const activity = [
    ...d.notes.map((n) => [n.updated, "Note · " + who(n.student)]),
    ...d.feedback.map((f) => [f.updated, "Feedback · " + who(f.student)]),
    ...d.bookings.map((b) => [b.updated, b.status + " · " + who(b.student)]),
  ]
    .sort((a, b) => b[0].localeCompare(a[0]))
    .slice(0, 4);
  const failed = d.mail.filter((m) => m.status === "Failed");
  return (
    stats([
      [d.students.filter((s) => s.active).length, "Active students"],
      [up.length, "Upcoming"],
      [pending.length, "Pending"],
      [hrs(scheduled), "Hours this week"],
      [d.feedback.filter((f) => f.status === "New").length, "Unread feedback"],
    ]) +
    `<div class="actions shortcuts">${primary("add", "＋ Add Student")}${btn("rule", "Publish availability")}${btn("nav:requests", "Review requests")}${btn("note", "Write update")}${btn("resource", "Add resource")}</div>` +
    (failed.length
      ? btn("nav:templates", failed.length + " email failures · View log")
      : "") +
    '<div class="columns">' +
    wrap(
      "Today’s schedule",
      appointments(
        d.bookings.filter(
          (b) => iso(b.begins) === d.today && b.status === "Confirmed",
        ),
        "No sessions today.",
      ) +
        (up.some((b) => iso(b.begins) !== d.today)
          ? "<h3>Coming up</h3>" +
            up
              .filter((b) => iso(b.begins) !== d.today)
              .slice(0, 2)
              .map(appointment)
              .join("")
          : ""),
    ) +
    wrap("Requests", appointments(pending.slice(0, 3), "All caught up.")) +
    "</div>" +
    wrap(
      "Recent activity",
      activity
        .map(([at, t]) => "<p>" + day(at) + " · " + h(t) + "</p>")
        .join("") || empty("No activity yet."),
    )
  );
}
function requests() {
  return (
    wrap(
      "Awaiting approval",
      appointments(
        d.bookings.filter((b) => b.status === "Pending"),
        "No pending requests.",
      ),
    ) +
    wrap(
      "Awaiting outcome",
      appointments(
        d.bookings.filter((b) => b.status === "Confirmed" && past(b)),
        "All outcomes recorded.",
      ),
    ) +
    wrap(
      "Upcoming",
      appointments(d.bookings.filter(upcoming), "Nothing scheduled."),
    ) +
    wrap(
      "Closed",
      appointments(
        d.bookings
          .filter((b) => !["Pending", "Confirmed"].includes(b.status))
          .reverse(),
        "No history yet.",
      ),
    )
  );
}
function booking() {
  return (
    (replacing
      ? "<p>Requesting a new time. The original booking stays confirmed until approval.</p>" +
        btn("nav:book", "Start a separate request")
      : "") +
    "<p>Pick an available start time. Nalini will review your request before it’s confirmed.</p>" +
    field("length", "Duration in minutes", length, d.settings.durations) +
    weekBar() +
    '<section id="slots" aria-live="polite">Looking up openings…</section>'
  );
}
function weekBar() {
  return `<div class="row shortcuts">${btn("week:-7", "← Previous")}<b>${day(week + "T12:00Z")} – ${day(plus(week, 6) + "T12:00Z")} · ET</b>${btn("week:7", "Next →")}</div>`;
}
async function loadSlots() {
  const box = $("#slots"),
    selected = length,
    { slots } = await post("slots", { week, duration: length });
  if (selected !== length || !box.isConnected) return;
  box.innerHTML =
    [...new Set(slots.map(iso))]
      .map(
        (dayKey) =>
          head(day(dayKey + "T12:00Z")) +
          '<div class="actions">' +
          slots
            .filter((v) => iso(v) === dayKey)
            .map((x) => btn("pick:" + Date.parse(x), hour(x)))
            .join("") +
          "</div>",
      )
      .join("") ||
    empty(
      "No openings for this duration and week. Try another week or duration.",
    );
}
function hours() {
  return (
    primary("rule", "＋ Publish availability") +
    " " +
    btn("schedule", "Schedule session") +
    weekBar() +
    wrap(
      "Week’s sessions",
      appointments(
        d.bookings.filter(
          (b) =>
            b.status === "Confirmed" &&
            iso(b.begins) >= week &&
            iso(b.begins) < plus(week, 7),
        ),
        "No confirmed sessions this week.",
      ),
    ) +
    wrap(
      "Hours & exceptions",
      "<p>Overrides replace weekly hours for that date. Blocked dates take priority. All times Eastern.</p>" +
        d.availability
          .map(
            (r) =>
              `<div class="line"><b>${r.kind === "weekly" ? ["", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"][r.weekday] : h(r.day)} · ${r.kind === "block" ? "Blocked through " + r.through : r.start_time.slice(0, 5) + " – " + r.end_time.slice(0, 5)}</b>${btn("removeRule:" + r.id, "Remove")}</div>`,
          )
          .join("") +
        btn("nav:settings", "Durations & buffers"),
    )
  );
}
function roster() {
  return (
    '<div class="row">' +
    field("search", "Find a student", "", "search") +
    primary("add", "＋ Add Student") +
    "</div><section>" +
    d.students
      .map(
        (s) =>
          `<div class="line" data-search="${h([s.name, s.grade, s.id, ...s.subjects].join(" "))}"><div><b>${h(s.name)}</b><p>${h(s.subjects.join(", "))}</p></div>${tag(!s.active ? "Archived" : s.onboarded ? (d.demo ? "Simulated onboarding" : "Onboarded") : "Onboarding incomplete")}${btn("student:" + s.id, "Open →")}</div>`,
      )
      .join("") +
    "</section>"
  );
}
function studentView(s) {
  child = s;
  const rows = forChild("bookings"),
    done = rows.filter((b) => b.status === "Completed");
  $("#page").innerHTML =
    btn("nav:students", "← All students") +
    head(
      s.name,
      btn("editStudent", "Edit") +
        btn("archiveStudent", s.active ? "Archive" : "Restore") +
        btn("deleteStudent", "Delete"),
    ) +
    `<small>ID · ${s.id}</small><p>Enrolled ${s.enrolled} · ${h(s.grade)} · ${h(s.subjects.join(", "))} · ${s.duration} min · ${s.format}</p><p>${h(s.goals)}</p><p>${done.length} completed · ${hrs(done)} hours</p>` +
    wrap(
      "Authorized accounts",
      d.links
        .filter((l) => l.student === s.id)
        .map(
          (l) =>
            `<div class="line"><div>${h(l.name)} · ${l.role}<p>${h(l.email)}</p></div><div class="actions">${l.active ? btn("reinvite:" + l.account, "Reinvite") + btn("revoke:" + l.account, "Revoke account") : "Revoked"}${btn("unlink:" + l.account, "Unlink")}</div></div>`,
        )
        .join("") + btn("link", "＋ Add account"),
    ) +
    head(
      "Learning record",
      btn("schedule", "Schedule session") + btn("note", "Write note"),
    ) +
    forChild("notes").map(noteCard).join("") +
    d.resources
      .filter((r) => assigned(r, s))
      .map(resourceCard)
      .join("") +
    history(rows);
}
const editTools = (key, r) =>
  admin
    ? '<div class="actions">' +
      btn((key === "notes" ? "note" : "resource") + ":" + r.id, "Edit") +
      btn("archive:" + key + ":" + r.id, r.archived ? "Restore" : "Archive") +
      btn("delete:" + key + ":" + r.id, "Delete") +
      "</div>"
    : "";
function resourceCard(r) {
  return `<article data-search="${h([r.title, r.topic, r.subject].join(" "))}" data-subject="${h(r.subject)}"><small>${h(r.subject)} · ${h(r.topic)} ${r.archived ? "· Archived" : ""}</small><h3>${h(r.title)}</h3><div class="actions">${r.filename ? `<a href="/api/file/${r.id}">Download PDF</a>` : ""}${r.url ? `<a href="${h(r.url)}" target="_blank" rel="noreferrer">Open resource ↗</a>` : ""}</div>${editTools("resources", r)}</article>`;
}
function library() {
  const rows = d.resources.filter((r) => admin || assigned(r, child));
  return (
    '<div class="row">' +
    field("search", "Search materials", "", "search") +
    field("filter", "Subject", "", [
      ["", "All subjects"],
      ...new Set(rows.map((r) => r.subject)),
    ]) +
    (admin ? primary("resource", "＋ Add resource") : "") +
    '</div><div class="grid">' +
    (rows.map(resourceCard).join("") || empty("No resources assigned yet.")) +
    "</div>"
  );
}
function noteCard(n) {
  const r = find("resources", n.resource),
    b = find("bookings", n.booking);
  return `<article><small>${day(n.updated)} · ${h(who(n.student))} · ${n.archived ? "Archived · " : ""}${n.visibility === "Parents" ? "Parents only" : n.visibility}</small><h3>${h(n.title)}</h3>${b ? tag(b.subject + " · " + day(b.begins)) : ""}<p>${h(n.body)}</p>${r ? btn("material:" + r.id, r.title + " ↗") : ""}${editTools("notes", n)}</article>`;
}
function notes() {
  const rows = admin ? d.notes : forChild("notes");
  return (
    (admin ? primary("note", "＋ Write update") : "") +
    (rows.map(noteCard).join("") || empty("No updates yet."))
  );
}
function feedback() {
  const rows = admin ? d.feedback : forChild("feedback");
  return (
    (admin
      ? head(
          "Inbox · " +
            rows.filter((f) => f.status === "New").length +
            " unread",
        )
      : primary("writeFeedback", "＋ Private feedback")) +
    (rows
      .map((f) => {
        const parent = d.links?.find((l) => l.account === f.author)?.name;
        const b = find("bookings", f.booking);
        return `<article><small>${h(parent || "Parent")} · ${h(who(f.student))} · ${day(f.created)} · ${f.status}</small><h3>${h(f.category)} ${f.rating ? f.rating + "/5" : ""}</h3>${b ? tag(day(b.begins) + " · " + b.subject) : ""}<p>${h(f.body)}</p>${f.response ? "<b>Nalini’s reply</b><p>" + h(f.response) + "</p>" : ""}${admin ? btn("reply:" + f.id, "Review / respond") + btn("delete:feedback:" + f.id, "Delete") : ""}</article>`;
      })
      .join("") || empty("No feedback yet."))
  );
}
function templates() {
  return (
    '<div class="actions">' +
    Object.keys(d.templates)
      .map((k) => btn("template:" + k, k))
      .join("") +
    "</div>" +
    head("Email activity", btn("reload", "Refresh")) +
    "<p>Accepted means the provider accepted the message. Delivery to an inbox is separate.</p>" +
    d.mail
      .map(
        (m) =>
          `<div class="line"><div><small>${day(m.created)} · ${m.kind}</small>${h(m.email)}</div>${tag(m.status)}${h(m.error)}${m.status === "Failed" ? btn("retry:" + m.id, "Retry") : ""}</div>`,
      )
      .join("")
  );
}
function settings() {
  return (
    wrap(
      h(d.me.name),
      h(d.me.email) +
        " · " +
        d.me.role +
        "<p>Session reminders, progress and reply emails are optional. Sign-in and booking emails stay enabled.</p>" +
        btn(
          "preferences",
          d.me.notifications
            ? "Turn optional emails off"
            : "Turn optional emails on",
        ),
    ) +
    (admin
      ? wrap(
          "Booking rules",
          `<p>${d.settings.durations.join(", ")} min · ${d.settings.buffer} min buffer · ${d.settings.notice} h notice · ${d.settings.horizon} days ahead</p>` +
            btn("rules", "Edit rules"),
        )
      : wrap(
          h(child?.name || "Profile"),
          child
            ? h(child.subjects.join(", ")) +
                " · " +
                child.duration +
                " min · " +
                child.format
            : "",
        ))
  );
}
function studentFields(s = {}) {
  return (
    required("name", "Preferred name", s.name) +
    field("grade", "Grade (optional)", s.grade) +
    required(
      "subjects",
      "Subjects, separated by commas",
      s.subjects?.join(", "),
    ) +
    field("goals", "Learning goals", s.goals, "area") +
    '<div class="two">' +
    duration(s.duration || 60) +
    mode(s.format) +
    "</div>" +
    required("enrolled", "Enrollment date", s.enrolled || d.today, "date")
  );
}
const guardian = () =>
  field("parent", "Guardian name") +
  field("guardian", "Authorized guardian email", "", "email");
function onboard() {
  const id = crypto.randomUUID();
  const html =
    studentFields() +
    "<h3>Invitations</h3><p>Use a guardian email alone for younger learners. Add other guardians from the student profile.</p>" +
    guardian() +
    field("studentEmail", "Student email (optional)", "", "email") +
    '<h3>First session (optional)</h3><p>Leave both fields blank to schedule later. Uses the first subject and preferred duration. A manual booking can fall outside published hours.</p><div class="two">' +
    field("day", "Date", "", "date") +
    field("time", "Start · ET", "", "time") +
    "</div>" +
    field("details", "Meeting link or location instructions") +
    field("preparation", "Preparation instructions", "", "area") +
    field("personal", "Personal welcome note", "", "area") +
    required(
      "template",
      "Editable welcome template",
      d.templates.welcome[1],
      "area",
    ) +
    '<div id="previews"></div>';
  let approved, previewExisting;
  dialog("Add student", html, "Preview emails", async (v, form) => {
    const accounts = [];
    if (v.parent || v.guardian)
      accounts.push({ name: v.parent, email: v.guardian, role: "parent" });
    if (v.studentEmail)
      accounts.push({ name: v.name, email: v.studentEmail, role: "student" });
    if (!accounts.length) throw Error("Add at least one authorized account.");
    const payload = {
      ...v,
      id,
      subjects: split(v.subjects),
      duration: +v.duration,
      accounts,
      first:
        v.day || v.time
          ? { day: v.day, time: v.time, details: v.details }
          : null,
    };
    if (approved === JSON.stringify(payload)) {
      if (
        !d.demo &&
        previewExisting &&
        !confirm(
          "This will grant an existing account access to this child. Have you verified the relationship and email?",
        )
      )
        return;
      return change(
        "onboard",
        payload,
        "Profile created. Check Email Templates for delivery status.",
      );
    }
    const { preview } = await post("preview", payload);
    previewExisting = preview.some((m) => m.existing);
    $("#previews").innerHTML = preview
      .map(
        (m) =>
          `<article><small>${h(m.email)} ${m.existing ? "· Existing account — verify access" : ""}</small><h3>${h(m.subject)}</h3><p>${h(m.body)}</p><small>Portal link${payload.first ? " and calendar event" : ""} included · separate one-time invitation</small></article>`,
      )
      .join("");
    approved = JSON.stringify(payload);
    form.querySelector("button:last-child").textContent = d.demo
      ? "Create & simulate invitations"
      : "Approve & create accounts";
    $("#previews").scrollIntoView();
  });
  $("dialog form").oninput = () => {
    approved = null;
    $("#previews").innerHTML = "";
    $("dialog form button:last-child").textContent = "Preview emails";
  };
}
function related(student, value) {
  return field("booking", "Related session (optional)", value, [
    ["", "None"],
    ...d.bookings
      .filter((b) => b.student === student)
      .map((b) => [
        b.id,
        day(b.begins) + " " + hour(b.begins) + " · " + b.subject,
      ]),
  ]);
}
function noteForm(n = {}) {
  const sid = n.student || child?.id;
  const attachments = (id) =>
    related(id, n.booking) +
    field("resource", "Attach a library resource", n.resource, [
      ["", "None"],
      ...d.resources
        .filter((r) => !r.archived && assigned(r, find("students", id)))
        .map((r) => [r.id, r.title]),
    ]);
  dialog(
    "Notes & updates",
    (n.id ? "<b>" + h(who(sid)) + "</b>" : chooseStudent()) +
      field("title", "Title", n.title) +
      required("body", "Note", n.body, "area") +
      required("visibility", "Who can read this?", n.visibility, [
        ["Private", "Just me"],
        ["Family", "Student and guardians"],
        ["Parents", "Guardians only"],
      ]) +
      '<div id="related">' +
      attachments(sid) +
      "</div>",
    "Save note",
    (v) =>
      change("note", { id: n.id || crypto.randomUUID(), student: sid, ...v }),
  );
  const select = $("dialog [name=student]");
  if (select)
    select.onchange = () =>
      ($("#related").innerHTML = attachments(select.value));
}
function resourceForm(r = {}) {
  dialog(
    "Library resource",
    required("title", "Title", r.title) +
      required("subject", "Subject", r.subject, "text", 'list="subjects"') +
      '<datalist id="subjects">' +
      [...new Set([...categories, ...d.students.flatMap((s) => s.subjects)])]
        .map((x) => "<option>" + h(x) + "</option>")
        .join("") +
      "</datalist>" +
      field("topic", "Topic", r.topic) +
      field("url", "HTTPS link", r.url, "url") +
      field(
        "file",
        r.filename ? "Replace PDF (optional)" : "PDF up to 8 MB",
        "",
        "file",
        false,
        'accept="application/pdf"',
      ) +
      check(
        "by_subject",
        "Share with all students studying this subject",
        r.by_subject,
      ) +
      "<h3>Individual access</h3>" +
      d.students
        .map((s) => check("s" + s.id, s.name, r.students?.includes(s.id)))
        .join(""),
    "Save resource",
    async (v) => {
      const students = d.students.filter((s) => v["s" + s.id]).map((s) => s.id);
      const data = {
        id: r.id || crypto.randomUUID(),
        title: v.title,
        subject: v.subject,
        topic: v.topic,
        url: v.url,
        by_subject: !!v.by_subject,
        students,
      };
      if (v.file.size) {
        if (v.file.size > 8388608) throw Error("Maximum size is 8 MB.");
        data.filename = v.file.name;
        data.file = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result.split(",")[1]);
          reader.onerror = reject;
          reader.readAsDataURL(v.file);
        });
      }
      return change("resource", data);
    },
  );
}
let replacing;
async function handle(command) {
  const [key, id, sub] = command.split(":");
  const b = d.bookings?.find((x) => x.id === id);
  const cfg = d.settings;
  switch (key) {
    case "intake": {
      const x = d.inquiries.find((i) => i.id === id);
      return dialog(
        x.name,
        `<p style="white-space:pre-wrap;overflow-wrap:anywhere">${h(x.message)}</p><label>Status<select name="status">${["New", "Contacted", "Closed"].map((v) => `<option ${v === x.status ? "selected" : ""}>${v}</option>`).join("")}</select></label>`,
        "Save",
        (v) => change("intake", { id, status: v.status }),
      );
    }
    case "demo":
      return signIn(id + "@example.test");
    case "fresh":
      accessToken = null;
      await api("logout", {});
      return refresh();
    case "access":
      await api("access", { token: accessToken });
      accessToken = null;
      return refresh();
    case "logout":
      await api("logout", {});
      location.reload();
      return;
    case "inbox": {
      const { messages } = await api("demo");
      return dialog(
        "Test inbox",
        "<p>Fictional accounts only. No emails sent.</p>" +
          messages
            .map(
              (m) =>
                `<article><small>${h(m.to)}</small><b>${h(m.subject)}</b><p>${h(m.text.split("http://127.0.0.1")[0])}</p>${m.link.includes("#access=") ? btn("testLink:" + m.link.split("=")[1], "Use test link") : ""}</article>`,
            )
            .join(""),
      );
    }
    case "testLink":
      await api("access", { token: id });
      location.reload();
      return;
    case "nav":
      modal.close();
      replacing = null;
      tab = id;
      await refresh();
      window.scrollTo(0, 0);
      return;
    case "close":
      modal.close();
      return;
    case "reload":
      return refresh();
    case "week":
      week = plus(week, +id);
      render();
      if (tab === "book") await loadSlots();
      return;
    case "pick":
    case "schedule": {
      const starts = key === "pick" ? new Date(+id) : null;
      const student = child;
      dialog(
        starts ? "Request a session" : "Schedule session",
        (starts
          ? "<p>" +
            day(starts) +
            " · " +
            hour(starts) +
            " ET · " +
            length +
            " min</p>"
          : chooseStudent() + whenFields() + duration(student?.duration)) +
          required(
            "subject",
            "Subject",
            find("bookings", replacing)?.subject || student?.subjects[0],
          ) +
          mode(find("bookings", replacing)?.format || student?.format) +
          field("note", "What would you like to cover?", "", "area") +
          (admin ? field("details", "Meeting details") : "") +
          (replacing
            ? "<p>Your existing booking stays confirmed until this change is approved.</p>"
            : ""),
        starts ? "Submit request" : "Confirm session",
        async (v) => {
          await change(
            starts ? "request" : "schedule",
            starts
              ? {
                  ...v,
                  student: student.id,
                  day: iso(starts),
                  time: time(starts),
                  duration: length,
                  replaces: replacing,
                }
              : { ...v, duration: +v.duration },
            starts ? "Pending Nalini’s approval" : "Session confirmed",
          );
          replacing = null;
          tab = admin ? "requests" : "sessions";
          render();
        },
      );
      return;
    }
    case "details":
    case "review":
    case "mark": {
      const pending = b.status === "Pending",
        confirmed = b.status === "Confirmed";
      const original = find("bookings", b.replaces);
      let body =
        details(b) +
        (original
          ? "<p>Change requested from " +
            day(original.begins) +
            " · " +
            hour(original.begins) +
            "</p>"
          : "") +
        "<p>" +
        h(b.note) +
        "</p>" +
        (confirmed ? calendarLinks(b) : "");
      if (pending && admin)
        body +=
          field(
            "details",
            "Meeting link or location",
            original?.details || b.details,
          ) +
          check("override", "Allow outside published availability") +
          btn("decline:" + id, "Decline");
      if (confirmed && past(b) && admin)
        body +=
          primary("complete:" + id, "Completed") +
          btn("missed:" + id, "No-show");
      if (upcoming(b)) body += btn("move:" + id, "Reschedule");
      if ((confirmed || pending) && (admin || upcoming(b) || pending))
        body += btn("cancel:" + id, "Cancel session");
      return dialog(
        "Session details",
        body,
        pending && admin ? "Approve" : "",
        (v) =>
          change("change", {
            id,
            status: "Confirmed",
            details: v.details,
            override: !!v.override,
          }),
      );
    }
    case "move":
      if (!admin) {
        modal.close();
        replacing = id;
        tab = "book";
        length = cfg.durations.includes(b.duration)
          ? b.duration
          : cfg.durations[0];
        render();
        return loadSlots();
      }
      return dialog(
        "Reschedule",
        whenFields(b) + field("details", "Meeting details", b.details),
        "Confirm change",
        (v) => change("change", { id, status: "Rescheduled", ...v }),
      );
    case "cancel":
    case "decline":
    case "complete":
    case "missed": {
      const status = {
        cancel: "Cancelled",
        decline: "Declined",
        complete: "Completed",
        missed: "No-show",
      }[key];
      if (confirm("Change session status to " + status + "?"))
        return change("change", { id, status });
      return;
    }
    case "rule": {
      const controls = (kind) =>
        (kind === "weekly"
          ? required(
              "weekday",
              "Weekly on",
              1,
              ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((x, i) => [
                i + 1,
                x,
              ]),
            )
          : required("day", "Date", d.today, "date")) +
        (kind === "block"
          ? required("through", "Through (inclusive)", d.today, "date")
          : required("start", "Start · ET", "", "time") +
            required("end", "End · ET", "", "time"));
      dialog(
        "Publish availability",
        field("kind", "Repeat", "weekly", [
          ["weekly", "Weekly hours"],
          ["override", "Date override"],
          ["block", "Vacation or blocked dates"],
        ]) +
          '<div id="rule">' +
          controls("weekly") +
          "</div>",
        "Publish",
        (v) =>
          change("rule", { ...v, weekday: v.weekday ? +v.weekday : undefined }),
      );
      $("dialog [name=kind]").onchange = (e) =>
        ($("#rule").innerHTML = controls(e.target.value));
      return;
    }
    case "removeRule":
      if (confirm("Remove this rule?")) return change(key, { id });
      return;
    case "rules":
      return dialog(
        "Booking rules",
        required(
          "durations",
          "Allowed minutes, separated by commas",
          cfg.durations.join(", "),
        ) +
          required(
            "buffer",
            "Buffer between sessions (minutes)",
            cfg.buffer,
            "number",
          ) +
          required("notice", "Minimum notice (hours)", cfg.notice, "number") +
          required("horizon", "Booking horizon (days)", cfg.horizon, "number"),
        "Save",
        (v) =>
          change("settings", {
            durations: split(v.durations).map(Number),
            notice: +v.notice,
            horizon: +v.horizon,
            buffer: +v.buffer,
          }),
      );
    case "preferences":
      return change(key, { enabled: !d.me.notifications });
    case "add":
      return onboard();
    case "student":
      return studentView(find("students", id));
    case "editStudent":
      return dialog("Student profile", studentFields(child), "Save", (v) =>
        change("student", {
          ...v,
          id: child.id,
          subjects: split(v.subjects),
          duration: +v.duration,
        }),
      );
    case "archiveStudent":
    case "deleteStudent":
      if (
        confirm(
          key === "deleteStudent"
            ? "Permanently delete this profile, sessions, feedback and notes?"
            : "Change enrollment status?",
        )
      )
        return change(key, { id: child.id });
      return;
    case "link":
      return dialog(
        "Authorize account",
        "<p>Verify the recipient’s identity, relationship and email before granting access to this student’s records.</p>" +
          required("name", "Account name") +
          required("email", "Authorized email", "", "email") +
          required("role", "Relationship", "parent", [
            ["parent", "Parent / guardian"],
            ["student", "Student"],
          ]),
        "Link and invite",
        (v) => change(key, { ...v, student: child.id }),
      );
    case "revoke":
    case "unlink":
    case "reinvite":
      if (
        confirm(
          {
            revoke: "Revoke access across all children?",
            unlink: "Remove access to this profile?",
            reinvite: "Send another secure invitation?",
          }[key],
        )
      )
        return change(key, { student: child.id, account: id });
      return;
    case "note":
      return noteForm(find("notes", id));
    case "resource":
      return resourceForm(find("resources", id));
    case "material":
      return dialog("Attached resource", resourceCard(find("resources", id)));
    case "archive":
    case "delete":
      if (key === "archive" || confirm("Permanently delete this record?"))
        return change(key, { table: id, id: sub });
      return;
    case "writeFeedback":
      return dialog(
        "Private feedback",
        "<p>Only you and Nalini can see this feedback about " +
          h(child.name) +
          ".</p>" +
          field("category", "Category", "", [
            "",
            "Tutoring experience",
            "Communication",
            "Scheduling",
            "Student progress",
            "Suggestions",
            "Other concerns",
          ]) +
          field("rating", "Rating out of 5 (optional)", "", [
            "",
            1,
            2,
            3,
            4,
            5,
          ]) +
          related(child.id) +
          required("body", "Feedback", "", "area"),
        "Send to Nalini",
        (v) =>
          change("feedback", {
            ...v,
            student: child.id,
            rating: v.rating ? +v.rating : null,
          }),
      );
    case "reply": {
      const f = find("feedback", id);
      return dialog(
        "Review feedback",
        "<p>" +
          h(f.body) +
          "</p>" +
          field(
            "status",
            "Status",
            f.status === "New" ? "Reviewed" : f.status,
            ["New", "Reviewed", "Resolved", "Archived"],
          ) +
          field("response", "Reply to this parent", f.response, "area"),
        "Save response",
        (v) => change("reply", { id, ...v }),
      );
    }
    case "template": {
      const [subject, body] = d.templates[id];
      return dialog(
        "Edit " + id,
        required("subject", "Subject", subject) +
          required("body", "Email text", body, "area") +
          "<p>Portal links are appended automatically. Keep welcome placeholders for personalized details. Keep updates and feedback notifications free of student details.</p>",
        "Save",
        (v) => change("template", { ...v, kind: id }),
      );
    }
    case "retry":
      return change(
        "retry",
        { id },
        "Retry queued. Refresh the email log to check.",
      );
  }
}
document.addEventListener("click", (e) => {
  const action = e.target.closest("[data-action]")?.dataset.action;
  if (action) {
    const button = e.target.closest("[data-action]");
    button.disabled = true;
    handle(action)
      .catch(error)
      .finally(() => (button.disabled = false));
  }
});
document.addEventListener("submit", async (e) => {
  e.preventDefault();
  const form = e.target,
    v = Object.fromEntries(new FormData(form));
  const button = e.submitter || form.querySelector("button:not([type=button])");
  if (button.disabled) return;
  button.disabled = true;
  try {
    if (form.id === "login") await signIn(v.email.toLowerCase(), v.password);
    else await submitter(v, form);
  } catch (e) {
    error(e);
  } finally {
    button.disabled = false;
  }
});
document.addEventListener("input", (e) => {
  if (["search", "filter"].includes(e.target.name)) {
    const query = $("[name=search]").value.toLowerCase(),
      subject = $("[name=filter]")?.value;
    for (const item of document.querySelectorAll("[data-search]"))
      item.hidden =
        !item.dataset.search.toLowerCase().includes(query) ||
        (!!subject && subject !== item.dataset.subject);
  }
});
document.addEventListener("change", (e) => {
  if (e.target.name === "mobilePage")
    handle("nav:" + e.target.value).catch(error);
  if (e.target.name === "child") {
    child = find("students", e.target.value);
    length = d.settings.durations.includes(child.duration)
      ? child.duration
      : d.settings.durations[0];
    replacing = null;
    render();
  }
  if (e.target.name === "length") {
    length = +e.target.value;
    $("#slots").textContent = "Looking up openings…";
    loadSlots().catch(error);
  }
});
if (location.hash.startsWith("#access=")) {
  accessToken = location.hash.slice(8);
  window.history.replaceState(null, "", location.pathname);
}
try {
  if (!window.portalOrigin) {
    app.innerHTML = `<main class="login">${brand}<div class="welcome"><small>Student &amp; Parent Portal</small><h1>The Nerd Network.</h1><img src="../book.svg" alt=""></div><p>Sign-in isn’t available yet. For scheduling or tutoring questions, <a href="mailto:nalinisnerds@gmail.com">email Nalini</a>.</p><a href="../">Back to tutoring ↗</a></main>`;
  } else if (window.portalOrigin !== location.origin) {
    location.replace(window.portalOrigin + "/nalinisnerds/portal/");
  } else if (accessToken) {
    d = { email: true };
    login();
  } else await refresh();
} catch (e) {
  app.innerHTML =
    '<main class="login">' +
    brand +
    "<h1>Portal unavailable</h1><p>" +
    h(e.message) +
    '</p><a href="../#join">Contact Nalini ↗</a></main>';
}
