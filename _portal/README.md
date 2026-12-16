# The Nerd Network Portal

Local, invite-only beta for Nalini’s Nerds. No public deployment or live mail is needed to evaluate it. The demo has an intentionally open fictional inbox. Never use it with real information.

## Run the demo

Use a regular non-root account, Node 22 or 24 and npm. From the extracted project directory run

```sh
cd _portal
npm ci
npm run dev
```

Open http://127.0.0.1:4173/nalinisnerds/ and select **Student & Parent Portal**, or visit http://127.0.0.1:4173/nalinisnerds/portal/ directly. Use exactly 127.0.0.1. The demo starts an isolated temporary PostgreSQL 18 database on 127.0.0.1 port 55887 using the platform binary installed with embedded-postgres. Close with Ctrl+C. Each restart seeds a fresh database. Never forward these ports, including through a public preview service. Use the supplied role shortcuts or request a simulated link for an invited account. Use separate browser profiles to keep accounts open at once. The marketing inquiry form is the existing external form, separate from this demo.

| Shortcut | Fictional email | Role |
|---|---|---|
| Nalini | nalini@example.test | Administrator |
| Jamie | jamie@example.test | Student |
| Sky | sky@example.test | Jamie’s guardian |
| Maya | maya@example.test | Student |
| Reese | reese@example.test | Maya’s guardian |

All portal mail goes to **Demo inbox** in the local process. No SMTP account or Resend configuration is needed. The email activity log distinguishes simulated, queued, provider-accepted, skipped and failed messages. A simulated onboarding state is only for testing.

Try the following with fictional details

1. In Headquarters, open Add Student, enter a name and subjects, then add an authorized guardian email. Add a first date and time together or leave both blank. The first item in Subjects is used for this optional first session. Preview both recipient variants, adjust the message and approve. A retry of the same creation uses a stable student ID.
2. Check the test inbox for invitations. New demo users can also sign in with their exact test email. Link more guardians under Students → Open. Reusing a verified guardian address lets a parent switch between children. Unlink removes one relationship. Revoke disables the entire account. Check identities before granting access.
3. Publish weekly windows, add specific-day replacements, or block a range. A day with overrides ignores all recurring hours. Blocks take priority. Use separate same-day windows for a shift crossing midnight. The booking grid uses 15-minute starts, Eastern wall time and validated durations. Gap and ambiguous DST slots are excluded. Manual tutor bookings can be outside public hours but cannot overlap. Settings control durations, notice hours, buffer minutes and the number of days ahead.
4. As Jamie, request a time. As Nalini, refresh the Requests tab, review and approve. A calendar download uses UTC instants and a stable UID with revision numbers. Changes require a fresh export. Imported events do not sync automatically. A family reschedule leaves the first session in place until approval and retains the original UID. You can request another open slot. For a new time overlapping the original, ask the tutor to use the direct reschedule control.
5. Record completed or missed sessions after their end. Only completed sessions contribute to completed hours. Weekly hours include completed and scheduled appointments, Monday through Sunday. No automatic completion. Reopen a section to refresh its data.
6. Assign a resource directly or by matching the subject text exactly. Use HTTPS links or a PDF up to 8 MB. To share a private resource only with one family, use a PDF and individual assignment. An external link inherits the destination’s permissions. Attaching a resource to a note references an existing assignment. Guardian-only notes do not narrow the resource’s own audience.
7. Notes default to private. The Family option includes the student and all linked guardians. Parents includes only authorized guardians. Feedback and replies stay between the individual submitting guardian and the administrator. Do not put sensitive information in templates, meeting descriptions or external calendar entries.

## Tests

```sh
npm test
```

This creates an independent temporary PostgreSQL database (55885) and loopback API (4174). Tests cover one-use invitations, guardian-only access, multi-child and multi-guardian isolation, private records and files, session conflict constraints, permissions, templates, status transitions, reminders and calendar times. No live email service is contacted.

For a browser regression pass use Python 3 with Playwright and Chromium. With a **fresh** demo running, use another terminal in _portal.

```sh
python3 -m pip install playwright
python3 -m playwright install chromium
python3 tests/browser.py
```

Set CHROMIUM to use an existing Chromium executable. Optionally set SCREENS to an existing private output directory. The test creates only fictional data and exercises three roles at 1440, 390 and 320 pixels wide.

## Architecture

- The updated marketing page and static portal client are in nalinisnerds/. The client reuses DM Sans, the book illustration, brand colors and the atom. No client build step.
- _portal/server.js owns authentication, protected routes, cookies and downloads. actions.js validates role and record access and implements workflows. calendar.js handles calendar files, Google links, DST and availability. mail.js contains templates, the outbox and worker. db.js and migrations/ create the PostgreSQL schema. demo.js, seed.js and local.js are local-only.
- For a roster of this size, PostgreSQL holds PDF bytes behind the same row-level permission checks as library records. The API streams them back as downloads. No public bucket or service keys in the client. Byte limits apply before storage. Only a PDF signature check is implemented. Use trusted materials and add scanning before accepting third-party files.
- The server issues one-time signed links through the mail provider, with database redemption state, then uses a random opaque session cookie. This implementation can use Supabase as managed PostgreSQL. It does not require Supabase Auth, Storage, API keys or Edge Functions. The same-origin Node API and background worker require an always-on host. GitHub Pages alone cannot run them.

## Preparing a hosted installation (only after approval)

1. Provision a dedicated private PostgreSQL database and Node host. In Supabase, use a separate project, restrict database network access, and obtain the direct PostgreSQL connection string from Connect. Use a direct or session-mode connection with verified TLS and the provider’s CA. Keep network out of exposed Data API schemas. A dedicated database owner must be able to create a schema and a NOLOGIN role, grant membership and switch to nn_reader. On managed plans with restricted role grants, arrange those permissions with the database administrator first. Use a dedicated database for this app and do not grant application tables or functions to anon or authenticated.
2. Install dependencies with npm ci --omit=dev in _portal. Copy .env.example to a private server environment. Use the host's secret manager in production. For local server administration Node can read a file with node --env-file=.env migrate.js. Set DATABASE_URL, ADMIN_EMAIL to the verified tutor mailbox, ORIGIN to the exact HTTPS origin without a path or trailing slash, and LINK_SECRET to a randomly generated secret such as the result of openssl rand -hex 32. The administrator mailbox must be controlled by the tutor. Run npm run migrate once with exported settings. The migrations are transactional and check the installed schema. Do not change ADMIN_EMAIL on a running system without reviewing accounts. A new email on migration adds another administrator.
3. Verify a sending domain with Resend, configure DNS as instructed, turn off click tracking for authentication links, and use a restricted sending key for RESEND_API_KEY. Set EMAIL_FROM to a verified identity such as Nalini’s Nerds <portal@your-verified-domain>. The administrator can receive at nalinisnerds@gmail.com. A personal Gmail address is not a verified sending domain. The marketing inquiry integration remains separate. No email provider means sign-in is unavailable in production. Never enable demo mode as a workaround.
4. Start with npm start and the settings exported by the host. Bind to loopback behind a TLS proxy or to the host’s isolated service network. Forward only the intended routes. Set PROXY_HOPS=1 only behind exactly one trusted proxy replacing forwarded IP headers. Rate-limit at the edge as well. Use one always-on worker instance initially. Never serve the repository root, .env, node_modules, migrations or the server folder as static content. Disable caching on /api. The demo endpoint is only registered by the local demo launcher.
5. Serve /nalinisnerds/portal/ and /api/ on the **same HTTPS origin**, including the relative fonts and illustration assets served by the Node application. Keep the public portfolio on GitHub Pages. Once the host is ready and publication is approved, replace the marketing page’s relative ./portal/ link with the absolute hosted portal URL before publishing the marketing files. On a separate domain, set portal back-links to the canonical public marketing URL. Never publish a live invitation flow on the GitHub Pages origin without a working same-origin API. Keep backend source and environment configuration out of the static artifact.
6. On staging use only consenting testers with fictional profiles and approved mailboxes. Test the administrator login link, invite acceptance, authorization, backups, delivery and revocation. Use the privacy checklist before adding anyone else.

## Delivery and operations

Access links are in URL fragments. The browser removes the fragment, then requires an explicit click to redeem it. Login links expire after 15 minutes, invitations after 48 hours, sessions after 12 hours. Session tokens are hashed in PostgreSQL. Rotating LINK_SECRET invalidates outstanding links. Existing sessions can be individually revoked or invalidated by clearing the sessions table in a maintenance window.

Email Templates shows non-login mail activity. Review errors and retry transient failures. Use Reinvite for expired invitations. Profile creation, links, the optional confirmed booking and queued email records commit together. The onboarding indicator waits for successful provider acceptance of required messages. It does not assert delivery or invitation redemption. Failed sends are retried manually. The worker runs every minute and queues a reminder for sessions within 24 hours. It uses per-event recipient uniqueness and Resend idempotency keys. Provider retry windows are finite. Check the provider log before retrying an ambiguous old failure. Disable duplicate workers during deployments. No inbox delivery, bounce webhooks or automatic Google calendar changes are claimed.

A previous appointment can be cancelled, moved or marked by the tutor. An earlier email may still contain obsolete details, so the portal is the authoritative schedule. Account and booking emails stay on. Reminders, updates and replies can be turned off in Profile or Settings. Operational emails should contain only minimum necessary information. Do not add private notes or feedback content to templates.

See SECURITY.md for the data-access model and launch checklist.

## Connect GitHub Pages

The root render.yaml provisions a paid web service and private PostgreSQL database only when launched in Render. Review provider costs first. Supply ADMIN_EMAIL, a fresh ADMIN_PASSWORD using the provider secret manager, RESEND_API_KEY and verified EMAIL_FROM. Admin login requires the tutor password when configured and a one-time email link. Invited families use email links. Never run demo.js on Render.

Check /api/state and sign in at /nalinisnerds/portal/ on the assigned service. After verifying the service, put its exact HTTPS origin without a trailing slash in nalinisnerds/portal-config.js on GitHub Pages. Until then the static site keeps FormSubmit and displays an unavailable message. The Node host serves its own same-origin config. Connected inquiries save the full summary and queue a notification to nalinisnerds@gmail.com in one transaction. Check Student Requests and mail delivery status. Delete old intake records according to your retention policy using a protected database session. No enrollment occurs automatically.
