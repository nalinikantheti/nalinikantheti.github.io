# Privacy and launch checklist

The local demo is for fictional records only. It includes a role picker and test inbox. It must never be deployed, shared through a tunnel, or connected to a production database. A deployment requires the owner’s approval.

## Boundaries

- A trusted backend uses an isolated PostgreSQL owner connection. Only that backend sets network.actor in a transaction and changes to the NOLOGIN nn_reader role for scoped reads. Users have no direct database credentials. The owner can bypass RLS for authentication, aggregate availability and validated writes. Never expose the owner role or accept SQL from clients. The reader cannot write or read mail, invites, sessions or availability tables.
- Database policies restrict access to active linked children, notes by audience, feedback by author, and assigned resources and file bytes. Subject-wide sharing uses exact subject matching. The API removes unrelated assignment IDs. Pending requests do not reserve appointments. The exclusion constraint protects confirmed intervals, including when two requests compete. The server serializes schedule changes to validate buffers.
- All API writes require JSON and an exact Origin header. Production uses Secure, HttpOnly, SameSite cookies and expiring one-time links. Protect email accounts with MFA. Email-only access depends on inbox security. Consider a stronger administrator factor before live use.
- An authorized user can save downloads and calendar copies. Removing their portal access cannot recall existing copies. Never put secrets in public URLs or private records in Git, screenshots, analytics or application logs.

## Before accepting real students

- [ ] Obtain explicit launch approval. Use separate production credentials and verify the HTTPS origin, trusted proxy, rate limits, restricted DB network, server clock and encrypted backups. Verify the demo endpoint is absent.
- [ ] Have a qualified reviewer evaluate child privacy requirements for the ages, locations and services involved, including COPPA for covered US services involving children under 13, applicable state laws and any school agreements. This checklist is not a determination of compliance.
- [ ] Publish an accurate privacy notice, document necessary consent and verified guardian authority before collection, and provide a way to request access, correction or deletion. Use guardian-only accounts for younger learners. Do not ask for birth dates, home addresses or unrelated educational records.
- [ ] Review processor terms, email and calendar disclosures, data residency, retention and incident-response contacts. Keep external resources free of tracking or inappropriate sharing. Use only trusted PDFs.
- [ ] Check the two-family isolation tests on staging. Test a second guardian, removal of one child, archived students, disabled accounts, reused invitation links and denied PDF downloads. Audit administrator permissions and remediate failures before onboarding.
- [ ] Verify real inbox receipt with authorized test recipients, including reminders, cancellation and reply notifications. Review optional notification preferences. Back up and restore the database and PDF content on a schedule.
- [ ] Establish a documented deletion timeline. The worker prunes expired sessions and non-queued mail older than 90 days. Invitations are removed with their mail. Archived profiles, feedback, resources and notes otherwise persist until deleted. Close bookings before deleting a profile. Deletion cascades through linked records, removes assignments and clears orphaned family accounts. Library files are independent and must be reviewed and deleted separately. Purge provider logs, downloads and backups according to policy.
