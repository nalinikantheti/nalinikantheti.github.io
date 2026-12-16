import { DateTime as D } from "luxon";
export const zone = "America/New_York";
export const localTime = (x) => D.fromJSDate(new Date(x), { zone });
export const now = () => D.now().setZone(zone);
export function fail(message, status = 400) {
  throw Object.assign(Error(message), { http: status });
}
export function start(day, time) {
  const x = D.fromISO(day + "T" + time, { zone });
  if (
    !x.isValid ||
    x.toFormat("HH:mm") !== time ||
    x.getPossibleOffsets().length !== 1
  )
    fail("Choose a valid, unambiguous Eastern time.");
  return x;
}
export async function availability(q, week, duration) {
  const [cfg] = await q("select * from settings");
  if (!cfg.durations.includes(duration)) fail("Choose an allowed duration.");
  const first = D.fromISO(week, { zone }).startOf("week");
  if (!first.isValid) fail("Invalid week");
  const rules = await q("select * from availability");
  // No identities, event details or blocked intervals leave this function.
  const busy = await q(
    "select begins,duration from bookings where status in ('Confirmed','Completed','No-show') and begins between $1 and $2",
    first.minus({ days: 1 }).toJSDate(),
    first.plus({ days: 8 }).toJSDate(),
  );
  const results = new Set(),
    min = now().plus({ hours: cfg.notice }),
    max = now().plus({ days: cfg.horizon }).endOf("day");
  const mins = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  for (let i = 0; i < 7; i++) {
    const day = first.plus({ days: i }),
      stamp = day.toISODate();
    if (
      rules.some(
        (r) => r.kind === "block" && r.day <= stamp && stamp <= r.through,
      )
    )
      continue;
    let windows = rules.filter((r) => r.kind === "override" && r.day === stamp);
    if (!windows.length)
      windows = rules.filter(
        (r) => r.kind === "weekly" && r.weekday === day.weekday,
      );
    for (const w of windows)
      for (
        let m = mins(w.start_time);
        m + duration <= mins(w.end_time);
        m += 15
      ) {
        const x = day.set({ hour: Math.floor(m / 60), minute: m % 60 });
        if (
          x < min ||
          x > max ||
          x.hour * 60 + x.minute !== m ||
          x.getPossibleOffsets().length !== 1 ||
          x.offset !== x.plus({ minutes: duration }).offset
        )
          continue;
        if (
          !busy.some(
            (b) =>
              +x < +b.begins + (b.duration + cfg.buffer) * 60000 &&
              +x + (duration + cfg.buffer) * 60000 > +b.begins,
          )
        )
          results.add(x.toUTC().toISO());
      }
  }
  return [...results].sort();
}
export function calendar(b) {
  const stamp = (x) => localTime(x).toUTC().toFormat("yyyyMMdd'T'HHmmss'Z'");
  const begin = stamp(b.begins),
    end = stamp(+new Date(b.begins) + 60000 * b.duration);
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: b.subject,
    dates: begin + "/" + end,
    ctz: zone,
    location: b.format,
    details: b.details || "",
  });
  return {
    google: "https://calendar.google.com/calendar/render?" + params,
    begin,
    end,
  };
}
export function ics(b) {
  const c = calendar(b);
  const clean = (x) =>
    String(x || "")
      .replace(/\\/g, "\\\\")
      .replace(/[\r\n]+/g, "\\n")
      .replace(/[,;]/g, (m) => "\\" + m);
  function fold(line) {
    let out = "",
      n = 0;
    for (const char of line) {
      if (n + Buffer.byteLength(char) > 75) {
        out += "\r\n ";
        n = 1;
      }
      out += char;
      n += Buffer.byteLength(char);
    }
    return out;
  }
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Nalinis Nerds//Network//EN",
    "X-WR-TIMEZONE:" + zone,
    "BEGIN:VEVENT",
    "UID:" + b.id + "@nalinisnerds",
    "SEQUENCE:" + b.version,
    "DTSTAMP:" + now().toUTC().toFormat("yyyyMMdd'T'HHmmss'Z'"),
    "DTSTART:" + c.begin,
    "DTEND:" + c.end,
    "SUMMARY:" + clean(b.subject),
    "LOCATION:" + clean(b.format),
    "DESCRIPTION:" + clean(b.details),
    "STATUS:" + (b.status === "Cancelled" ? "CANCELLED" : "CONFIRMED"),
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ]
    .map(fold)
    .join("\r\n");
}
