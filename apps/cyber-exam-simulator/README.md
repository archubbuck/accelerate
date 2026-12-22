# Certification Practice preview

This Angular and Vercel Functions app verifies ISC2 Certified in Cybersecurity workflows for two synthetic tenant portals. Fieldstone Training has Trial access with a ten-question study cap and a ten-question, 20-minute exam. Northline Security has Basic plus Trial with a 100-question study cap and a 100-question, 120-minute exam.

The preview uses original development questions based on 25 concepts in four settings. Use a separately reviewed question bank for production publication. Preview entry creates a session-specific synthetic learner and signed tenant cookie. All eight reference catalog entries are listed. ISC2 CC keeps both verified blueprints. The other tracks use original five-question previews, with Network+ study available to Basic + Trial and its timed exam locked in both tenants. The preview generates a practice readiness report after three submitted exams for an eligible learner on one track. This is the preview's rule. Real identity enrollment and production tenant administration are outside Preview.

## Develop and verify

Install with `npm ci`. Apply the numbered migrations in `db/` in order to a dedicated nonproduction PostgreSQL database as the schema owner after creating a limited `exam_runtime` login. For existing databases with feedback and support tickets, apply `db/007-support-triage.sql` before deploying triage and replies. Set `DATABASE_URL` to the runtime role's connection string, `EXAM_PREVIEW_ENABLED=1`, and `EXAM_SESSION_SECRET` to a strong random value of at least 32 characters. Keep local values in an untracked `.env.local`. Use `npm run dev:api` and `npm run dev` for the local API and app.

Use `npm run typecheck`, `npm test`, and `npm run build`. Run `npm run verify` with `PREVIEW_ORIGIN` set to the deployed origin and `PREVIEW_ACCESS_COOKIE` supplied through the environment when Vercel Deployment Protection requires one. The hosted verification completes both exam lengths, checks answer reveal and repair of stale state via reload, and checks cross-learner authorization.

The Vercel project root is `apps/cyber-exam-simulator`. Scope synthetic session variables to Preview. Preview learner entry is disabled in production. For Vercel API and database access, keep the preview protected and use a database with only synthetic learner data.

Run `npm run verify:smoke` with the same Preview origin and optional access cookie for a short deployment check. It opens both tenant deep links, fetches the Angular bundle, checks JSON health and 404 responses, then starts and abandons one synthetic exam per portal. It confirms that each learner sees their own history and that the other tenant cannot read or change the exam. The health endpoint checks forced row-level security on the tenant data tables and confirms that the dashboard read policies exist.

## Production sign-in

Apply the common migrations through `db/015-support-assignment.sql` and then `db/017-production-identity.sql` to an isolated production database using the schema owner. Use a non-owner `exam_runtime` role for the app. Configure a live Clerk instance and associate its frontend with the app’s canonical HTTPS origin. The embedded Clerk sign-in returns to the tenant page where it opened. In Vercel Production only, set `DATABASE_URL`, `CLERK_PUBLISHABLE_KEY`, sensitive `CLERK_SECRET_KEY`, and `EXAM_PRODUCTION_AUTH_ORIGIN` with the exact HTTPS origin and no trailing slash. Set `EXAM_PRODUCTION_AUTH_ENABLED=1` when those are ready. Production ignores the synthetic Preview sessions and staff tokens.

Provision a row in `simulator_production_access` for each approved Clerk user ID and tenant. For learner access, first provision a new application UUID in `simulator_membership` for that tenant. Set the transaction-local `exam.tenant` and `exam.learner` when inserting that row as the schema owner. Link the UUID in `learner_id`. For staff access, set `support_staff_id` to an independent UUID. An account that needs both roles can have both columns populated. The runtime role only reads grants. Set `revoked_at` to revoke the grant, which takes effect on subsequent requests. Retain existing UUIDs when updating a grant so ticket and exam ownership remain stable.

The API validates the Clerk session and looks up a local grant on each request. Sign-in alone does not grant access to any tenant. The authenticated `learner-email-status` action returns a verification boolean. Email resolution uses the live Clerk user’s verified primary address and an active learner grant. Production support and exam report delivery are disabled, including retries, even if a send-mode variable is set.

Run `npm run verify:production-identity` on a disposable migrated database with `DATABASE_URL` for the runtime role and `EXAM_VERIFY_OWNER_DATABASE_URL` for the schema owner. The test creates temporary fixture accounts and exercises role grants, tenant isolation, revocation, and verified-email lookup with a stubbed identity-provider response. To verify live sign-in, use provisioned identities and the configured live Clerk instance on the canonical origin.


For production browser verification, run the **Exam Simulator production sign-in smoke test** workflow from `main`. The `exam-simulator-production-smoke` GitHub Actions environment restricts deployments to `main`, requires reviewer approval, and supplies `CLERK_SECRET_KEY` as an environment secret. Use the same Clerk production instance as the canonical deployment. The two existing smoke accounts need learner and support grants in their assigned tenant for all four cases to pass. The job uses short-lived Clerk tickets, checks the original return route and authenticated API authorization, and revokes each observed test session. It does not enable Clerk Test mode or exercise email delivery.

## Exam report delivery

Scored exams offer a PDF download. The PDF includes score, completion information and question review. Email uses the same PDF. Tenant and learner ownership apply to all report actions.

The default Preview email mode stores the email and PDF in a tenant-scoped capture mailbox with a synthetic address. The results screen shows a capture receipt and an attachment link. To test with real inboxes in a protected environment, set `EXAM_REPORT_MAIL_MODE=resend`, a verified `EXAM_REPORT_FROM`, a sensitive `RESEND_API_KEY`, and `EXAM_REPORT_MAILBOXES` to a JSON map of tenant slugs to explicitly designated test mailboxes. The API does not accept client-selected recipients. In Resend mode the receipt confirms provider acceptance. The hosted verification script exercises capture mode.

## Learner support

Signed-in preview learners can create a ticket, optionally link one of their recent timed exams or readiness reports, and reopen tickets from Support. The full Preview verification checks both context types, submission retries, direct ticket URLs, and isolation between tenants and between learners in the same tenant.

Staff use `/t/:tenant/support-queue` to filter tickets, post replies, and set a status. Learners can view the conversation and reply from ticket detail. A learner reply to a ticket waiting for them moves it back to Open. A resolved ticket stays readable and staff can set it back to Open.

Staff sign-in is available in protected Preview with configured synthetic accounts. Set `EXAM_SUPPORT_STAFF_PREVIEW` to a JSON object keyed by tenant slug, with an array of `{"id":"<UUID>","tokenHash":"<lowercase SHA-256 hex>"}` records per tenant. Generate a different 32-byte random base64url token and UUID for each test identity. Use the token to sign in and keep only its digest in the server configuration. Removing the account or rotating its token invalidates its staff session. Keep both tenant tokens separate from learner credentials and outside source control.

Run `npm run verify:support-triage` with the same Preview origin and optional access cookie. Set `EXAM_SUPPORT_TEST_TRIAL_TOKEN` and `EXAM_SUPPORT_TEST_BASIC_TOKEN` in the test client to the tokens for the configured synthetic staff accounts.

### Issue links and notifications

Apply `db/009-support-context-mail.sql` before deploying contextual reports and support email. Scored exams, individual reviewed questions, and readiness reports can open a ticket with verified context. The app stores the question identifier without copying the question into the ticket.

Support notifications default to capture mode. A new ticket queues a notice for the tenant staff inbox. Each staff reply queues a notice for the learner test inbox. The messages include only the ticket reference and where to view it. In protected Preview, set `EXAM_SUPPORT_MAIL_MODE=resend`, `EXAM_SUPPORT_FROM`, `RESEND_API_KEY`, and `EXAM_SUPPORT_MAILBOXES` as a JSON map of tenant slugs to `{"staff":"<approved test address>","learner":"<approved test address>"}` records. The learner mailbox is a synthetic Preview destination shared by test learners in that tenant.

Production support mail defaults to off for each tenant. To enable live delivery, set the Vercel Production `EXAM_SUPPORT_PRODUCTION_LIVE_TENANTS` JSON map with a release identifier for each enabled tenant (for example, `{"trial-lab":"fieldstone-v1"}`). Each tenant also needs a valid entry in the production staff mailbox map. Removing a tenant pauses its mail after deployment. Use a new release identifier on resumption to exclude previously queued mail. Live delivery takes precedence over the separate one-ticket canary for an enabled tenant. Keep `EXAM_SUPPORT_PRODUCTION_CANARY_ENABLED=0` outside the test. In Vercel Production, configure the verified `EXAM_SUPPORT_FROM` and a dedicated sending-only `RESEND_API_KEY`. Store the approved production support addresses as a JSON map of tenant slug to email in `EXAM_SUPPORT_PRODUCTION_STAFF_MAILBOXES`. Configure the canary as a sensitive `EXAM_SUPPORT_PRODUCTION_CANARY` JSON object containing `tenant`, the stable `learner` and `staff` grant UUIDs, the planned `ticketKey` and `replyKey` submission UUIDs, and the approved `staffTo` and `learnerTo` inboxes. The canary only queues its planned authenticated ticket and staff reply, checks the learner’s current verified primary Clerk email before queuing and sending, and excludes prior outbox rows. In the protected production smoke environment, set the `EXAM_SUPPORT_CANARY_RUN` secret to a JSON object with the same `tenant`, `ticketKey`, and `replyKey`, plus the verified `learnerEmail`. Dispatch the production smoke workflow with the support canary option selected. It uses the tenant's existing smoke account as staff, which requires a temporary support grant matching the configured `staff` UUID. Confirm actual receipt of both emails, then turn the canary off and remove the temporary grant.


The app attempts delivery after commit. The staff queue can retry one pending email at a time. Resend retries use the original payload and deduplication key for at most 23 hours from the first attempt. A change to the configured sender or recipient pauses that notification. Run `npm run verify:support-mail` with `DATABASE_URL` pointing to a disposable local test database with the migrations applied. It injects a fake provider and exercises the failure and retry path.

## Learner feedback

Apply `db/010-feedback-context.sql` to an existing Preview database before deploying contextual feedback. Learners can report a question from a scored review or submit feedback on a generated readiness report. Both actions use the same form as the Feedback page and keep the linked context in submission history.

Apply `db/012-feedback-resource-ticket.sql` after the question and readiness migration. A learner can give feedback on a study resource shown for a missed question or from their own ticket detail. The source stays open, and feedback on a ticket leaves its status and conversation intact.

Run `npm run verify:feedback` against an enabled Preview using the same origin and access cookie. This check creates synthetic exams and feedback and verifies private history, exam, question, readiness, study resource, and ticket context ownership, retry deduplication, and pagination.

### Staff feedback queue

Apply `db/014-feedback-staff-queue.sql` before deploying the feedback queue. A Preview database with the same schema from the earlier 013 feedback migration already meets this requirement. Staff use `/t/:tenant/feedback-queue` with the same tenant-specific sign-in as the support queue. Feedback details show the linked context. Marking a submission as reviewed records the first reviewer and timestamp in an insert-only record.

The staff queue searches the full comment using case-insensitive literal text. Feedback type and issue classification can be combined with review status, including unclassified submissions. Filtered views keep their criteria when paging or returning from a submission.

Run `npm run verify:feedback-queue` against protected Preview with the same staff test tokens and access cookie as support triage. Use capture mode for support email when running this test, which creates a synthetic ticket.

## Tenant admin dashboard

Apply `db/013-admin-dashboard.sql` as the schema owner on the verified Preview database after the support-triage migration. The migration installs the three tenant-scoped dashboard read policies and can also run on Preview databases that already received those policies.

Staff configured in `EXAM_SUPPORT_STAFF_PREVIEW` can sign in through their tenant's support queue. An account entry with `"role":"admin"` can also open `/t/:tenant/admin`. An omitted role or `"role":"support"` grants support access. Existing support sessions remain valid. Changing or removing an admin grant invalidates the old admin session. Use separate synthetic accounts for each tenant and role.

Run `npm run verify:admin` with the protected Preview origin and its optional access cookie. Provide `EXAM_ADMIN_TEST_TRIAL_TOKEN`, `EXAM_ADMIN_TEST_BASIC_TOKEN`, `EXAM_SUPPORT_TEST_TRIAL_TOKEN`, and `EXAM_SUPPORT_TEST_BASIC_TOKEN` in the verification client. The dashboard counts synthetic learner enrollments, submitted timed exams and tickets in the Open status. The endpoint is read-only and all metrics are tenant-scoped.

### Ticket assignment

Apply `db/015-support-assignment.sql` before deploying. Staff can assign or unassign tickets within their tenant and filter by **Assigned to me** or **Unassigned**. The roster comes from the existing tenant staff configuration and supports an optional `displayName`. Changes record the acting staff member and time. Assignment details are available to staff only.

Run `npm run verify:staff-operations` with the same four staff test tokens and Preview access cookie as `verify:admin`. Run with support email in capture mode.

## Stripe sandbox subscriptions

Apply the billing migrations through `db/020-billing-mode-primary-key.sql` to the Preview database before deploying this change. Add the native Stripe Marketplace integration to the simulator's Preview environment and use its test-mode `STRIPE_SECRET_KEY`. Configure these additional Preview variables on the billing branch:

| Variable | Value |
| --- | --- |
| `EXAM_STRIPE_PRICE` | Sandbox recurring monthly Price ID |
| `EXAM_STRIPE_CHECKOUT_ENABLED` | Set to `1` only on the sandbox branch that should create test checkout sessions |
| `EXAM_STRIPE_RETURN_ORIGIN` | Stable HTTPS Preview origin, without a trailing slash |
| `EXAM_STRIPE_WEBHOOK_SECRET` | Signing secret for the sandbox's webhook endpoint |

Enable invoice history, payment method updates, and cancellation at period end in the sandbox's Customer Portal. Register the sandbox webhook at `/api/stripe-webhook` on the stable Preview origin for `checkout.session.completed`, `invoice.paid`, `invoice.payment_failed`, `customer.subscription.updated`, and `customer.subscription.deleted`. For a protected Preview, use Vercel's documented automation bypass for the callback. Keep both secrets out of logs.

Verify using three independent browser contexts. Enter `trial-lab` twice and `basic-lab` once. Confirm the subscriber tiers are locked and free samples are available in all three, then complete Stripe Checkout with a sandbox test card in the first learner's browser. Once the webhook arrives, check that Billing reports access and can open the portal. Start the paid exam as that learner and confirm the other two still see the lock and receive HTTP 403 from a direct paid exam start. Confirm a free certification remains available. The Stripe customer belongs to the tenant's synthetic learner cookie, which expires after eight hours. Run the complete verification within that session.

### Production billing and the purchase switch

Apply `db/019-billing-provider-mode.sql` and `db/020-billing-mode-primary-key.sql` after the existing billing migration. Existing billing rows are sandbox rows. The API checks billing against the authenticated tenant and stable learner membership, with separate sandbox and live modes. Production billing provider configuration requires production Clerk sign-in and a matching canonical billing return origin.

Leave `EXAM_STRIPE_CHECKOUT_ENABLED` unset or set it to `0` to pause new Checkout Sessions. The portal, signed webhooks, and existing entitlements continue working with valid provider configuration. Live checkout additionally requires `EXAM_STRIPE_LIVE_CHECKOUT_ENABLED=1` and a reviewed paid bank. Keep both checkout switches off when releasing the banks to existing subscribers.

Live Checkout displays the configured Stripe Price in its original currency. After enabling both Production checkout switches, run the protected production smoke workflow with `public_checkout` selected. It opens the live monthly offer and verifies both five-question samples for the existing free learners in Fieldstone and Northline without submitting a payment.

Production runs `/api/stripe-delivery-monitor` every 15 minutes. Keep its Vercel `CRON_SECRET` and the separate live Stripe restricted key `EXAM_STRIPE_EVENTS_KEY` in Production. The Stripe key requires only Events Read. The job reports a 503 if a billing event at least 15 minutes old remains undelivered, or if it cannot check Stripe. The Events API reports delivery across all destinations in the Stripe account. Revisit the alert's scope before adding another live destination for the same event types.

Cloud+ and Security+ each have five free sample questions and a separate bank of 90 original multiple-choice questions for subscribers. The banks follow the domain weights in the [Cloud+ CV0-004 objectives](https://lecbyo.files.cmp.optimizely.com/download/1caf96e2bef111efba33a6b3d2c966cf) and the [Security+ SY0-701 objectives](https://maylortaylor.github.io/secplusstudy/files/CompTIA%20Security%2B%20SY0-701%20Exam%20Objectives%20%287.0%29_Jan2026.pdf). Each item records an objective, four choices, a correct answer, and a rationale. The banks contain original practice questions in the simulator’s single-answer format.

Fieldstone timed exams use the existing 10-question limit and draw proportionally across domains. Northline timed exams use all 90 bank items with a 90-minute limit. Study sessions draw from the same bank within tenant limits. Set the Production-only `EXAM_PRODUCTION_SUBSCRIBER_BANKS_ENABLED` variable to `1` to release the full banks to learners with a current live-mode entitlement in their own tenant. Free learners keep both five-question samples. The existing entitlement requirement continues to apply to saved subscriber attempts when checkout is paused.


### Learner directory and invitations

Apply `db/017-learner-invitations.sql` to the verified Preview database. Tenant administrators use `/t/:tenant/admin/users` to search existing learners, view pending and expired invitations, and create invitation links. The same pending invitation can be copied again by entering the original name and email. An expired invitation can be issued again.

Invitations are Preview-only and valid for seven days. Share the link manually with a synthetic learner. No email is sent and the address is not treated as verified. A single acceptance creates a learner membership for the issuing tenant. An existing learner session is preserved, so use a private browser window when accepting another invitation. Production activation depends on the production identity and verified-email flow.

Run `npm run verify:invitations` with the same four staff test tokens and access cookie as `verify:admin`.


### Certification access roster

Apply `db/018-certification-access-roster.sql` to the verified Preview database. Tenant administrators can choose a certification in `/t/:tenant/admin/certification-access` and search enrolled learners by name, email, or ID. The roster reports study and timed-exam access using the same tenant policy and paid-through entitlement cutoff as the simulator. Pending invitations and billing identifiers are excluded.

Run `npm run verify:roster` with the Preview origin, optional access cookie, and the same four staff verification tokens used by `verify:admin`.


The certification access roster counts all learners matching the current certification and search, with **Has access** defined as access to either timed exams or study. Export CSV applies the same filters to the full result set. Expand **View learner** to see the reason for each mode and the subscription expiration when available.

### User management

Apply `db/022-user-management.sql` as the schema owner before deploying this version. Production invitations use `EXAM_SESSION_SECRET` (at least 32 random characters) for shareable links and require a Clerk account with the invited verified primary email. The app does not email invitation links. Existing preview invitations keep their current behavior.

Tenant administrators can search people and invitations, view Clerk identity dates, manage the learner's tenant display name, membership, access date and certification restrictions, and view the audit entries for the record. The learner permission does not grant access to this workspace. Support and admin identities are protected from learner-management edits. Removing access preserves the learner's attempts and other tenant memberships, and can be reversed in the same workspace. Certification restrictions apply to both included and subscription practice. Stripe controls paid billing independently.

### User activity reports

Administrators open **Menu → User activity** at `/t/:tenant/admin/user-activity`, search tenant users by name, email or user ID, and select a user to view their read-only report. Pending invitations do not appear in this search. Existing user-profile links and bookmarked activity URLs continue to work. Both search and report use the existing `admin.users.read` permission and tenant-scoped API; no additional roles or migrations are required for the search page. The report shows the selected tenant's account access, exam attempts, question outcomes, sessions and access audit events. Exports use the filtered rows in the selected view. Apply `db/024-tenant-session-history.sql` to record verified tenant entries and app sign-outs. Earlier sessions, identity-provider failures and unrecorded question metadata are unavailable.

### Tenant licenses

Apply `db/023-tenant-licenses.sql` before configuring tenant licenses. Tenant admins can purchase a monthly seat quantity, assign seats to enrolled learners, and release them from User management → Tenant licenses. An assignment provides the same subscriber certification access as an individual subscription while the seat is paid. Existing individual subscriptions continue independently.

Use a separate Stripe recurring USD price with monthly, per-unit, licensed billing (`EXAM_STRIPE_TENANT_PRICE`). Set `EXAM_STRIPE_TENANT_PORTAL_CONFIGURATION` to a dedicated portal with invoices, payment methods, and cancellation enabled. Disable plan and quantity edits in that portal; the application handles seat quantity changes and payment confirmation. The existing signed Stripe webhook handles tenant and learner billing with separate customers. Give the Stripe key access to prices, customers, Checkout Sessions, subscriptions and portal sessions.

Set `EXAM_STRIPE_TENANT_CHECKOUT_ENABLED=1` only in environments that should accept tenant purchases. Live tenant checkout additionally requires `EXAM_STRIPE_TENANT_LIVE_CHECKOUT_ENABLED=1` and the production subscriber banks. Pausing purchases leaves paid seats and billing management available. If capacity changes outside the app, seats beyond the paid quantity pause until capacity returns or the admin releases those assignments.

### Tenant role management

Apply `db/025-role-management.sql` to the target database **before** deploying this version. The migration is additive. Administrators can access Menu → Role management, search existing tenant accounts, assign or change a tenant administrator/support role, or revoke staff privileges without removing learner access or historical staff identifiers. System-wide roles and new custom role definitions are intentionally not exposed. Existing revoked tenant grants cannot be restored here. Preview token accounts are configured externally and are not editable; a preview administrator can grant roles to existing preview learner sessions. Production grants use the existing Clerk-to-tenant mapping. Changes are written transactionally to the existing append-only user audit table; the role page displays the latest 50. Self-role changes and stale updates are rejected. Existing license checkout configuration is unchanged.
### Certification management

Apply `db/028-certification-management.sql` to the target database before deploying this version. Admins can manage tenant-specific certification details at `/t/:tenant/admin/certifications`. The built-in certification slugs are immutable because they identify question banks, learner access, and historical attempts. Newly created certifications remain drafts (no learner access or questions); archiving and restoring drafts is non-destructive. No changes are made to bank content or billing.

Passing scores are percentages (1–100), captured on new attempts; progress pass counts use that captured score. Readiness retains its separate 70% benchmark. An optional duration caps new attempts without extending membership/sample/subscriber limits. Existing deadlines are retained. Objectives and links are only shown to learners when enabled, and links must use HTTP(S).


### Permission management

Tenant administrators can open **Menu → Permission management** to search the
read-only catalog by key, display name, description, or role. The catalog is
served only to authorized administrators within the selected tenant and reflects
the current staff permission grants (including production/preview differences).
It does not modify role assignments, learner entitlements, or billing switches.

### Question management

Apply `db/029-question-management.sql` (identical to the previously applied Preview migration `025-question-management.sql`; do not apply twice) to the intended database before deploying this version.
The administrator-only Questions page at `/t/:tenant/admin/questions` lists existing original practice questions by certification and free/sample or subscriber bank. Tenant-specific overlays create, edit, archive and restore records without altering source fixtures or other tenants. Revision conflicts prevent lost edits, and changes record actor, time and before/after content in an append-only tenant-scoped audit table. New attempts use active managed questions; existing attempts retain their original snapshots. Available question counts are capped by active bank size and existing entitlement limits. Existing fixture difficulty is unassigned until explicitly set. The current scoring engine supports one correct choice; multi-select question types require a separate learner/scoring migration.
