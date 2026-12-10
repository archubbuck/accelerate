# Certification Practice preview

This Angular and Vercel Functions app verifies ISC2 Certified in Cybersecurity workflows for two synthetic tenant portals. Fieldstone Training has Trial access with a ten-question study cap and a ten-question, 20-minute exam. Northline Security has Basic plus Trial with a 100-question study cap and a 100-question, 120-minute exam.

The preview uses original development questions based on 25 concepts in four settings. Use a separately reviewed question bank for production publication. Preview entry creates a session-specific synthetic learner and signed tenant cookie. All eight reference catalog entries are listed. ISC2 CC keeps both verified blueprints. The other tracks use original five-question previews, with Network+ study available to Basic + Trial and its timed exam locked in both tenants. The preview generates a practice readiness report after three submitted exams for an eligible learner on one track. This is the preview's rule. Real identity enrollment and tenant administration are outside this slice.

## Develop and verify

Install with `npm ci`. Apply `db/001-preview.sql` and `db/002-catalog-readiness.sql` in order to a dedicated nonproduction PostgreSQL database as the schema owner after creating a limited `exam_runtime` login. Set `DATABASE_URL` to the runtime role's connection string, `EXAM_PREVIEW_ENABLED=1`, and `EXAM_SESSION_SECRET` to a strong random value of at least 32 characters. Keep local values in an untracked `.env.local`. Use `npm run dev:api` and `npm run dev` for the local API and app.

Use `npm run typecheck`, `npm test`, and `npm run build`. Run `npm run verify` with `PREVIEW_ORIGIN` set to the deployed origin and `PREVIEW_ACCESS_COOKIE` supplied through the environment when Vercel Deployment Protection requires one. The hosted verification completes both exam lengths, checks answer reveal and repair of stale state via reload, and checks cross-learner authorization.

The Vercel project root is `apps/cyber-exam-simulator`. Set runtime variables only in Preview. Preview learner entry is disabled in production. For Vercel API and database access, keep the preview protected and use a database with only synthetic learner data.
