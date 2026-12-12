# Campaign Promotion

A content-managed, single-page campaign template with fixed navigation, social updates, About and commitments, and tabbed Topics. The admin workspace uses published Accelerator SDK React components and lets editors manage content and media.

## Run locally

Requires Node.js 24 and PostgreSQL. Create a `harborfield` database, copy [.env.example](.env.example) to `.env.local`, and configure your database connection string.

```sh
npm ci
npm run dev -- --hostname 127.0.0.1
```

Open [Harborfield](http://localhost:3000) or its [workspace](http://localhost:3000/admin). The default local demo credentials are `owner` and `local-demo-owner`. For a second installation, create an independent PostgreSQL database and set `SITE_ID=alder-trails`, `SITE_PRESET=alder-trails`, its `DATABASE_URL`, and the appropriate `SITE_URL`. Use a separate `NEXT_DIST_DIR` for simultaneous development servers. Both installations use the same template. The sample organizations are fictional and their outbound links use reserved domains.

Use `SITE_PRESET=blank` and a fresh database for a new site. Fixtures seed only when the configured site does not exist.

## Content workflow

- Edit the fixed sections from the content workspace. Add, reorder, archive or delete collection records.
- Upload still PNG, JPEG, WebP or AVIF images up to 3.5 MB and 24 megapixels. Select a replacement version in the related editor before publishing.
- Save drafts separately from the live site. Preview the saved draft using the public renderer. An owner may publish or restore a prior release into the draft.
- Editors manage drafts and media. Owners publish, restore, manage editor access and see recent activity. Exchange new editor passwords privately.

## Vercel

Build the app directory as a Next.js project on Node.js 24. Set `DATABASE_URL`, `CONTENT_SESSION_SECRET` (at least 32 characters), and `CONTENT_OWNER_PASSWORD` (at least 16 characters) before first boot. Set `SITE_URL` only when using an explicit canonical HTTPS origin. The owner password setting initializes a new workspace. Change the password through the workspace after initialization.

Use an independent PostgreSQL database per organization. The app initializes its two tables on first request and stores image derivatives in PostgreSQL. Hosted production uses [Campaign Promotion](https://accelerate-campaign-promotion.vercel.app/).

## Verification

Run `npm run typecheck`, `npm test`, and `npm run build`. Install Chromium via `npx playwright install chromium`. Set `WEBSITE_TEST_HARBORFIELD_DB` and `WEBSITE_TEST_ALDER_DB` to two empty PostgreSQL databases, then run `npm run test:browser`.

## Fixture media

The posters use [St Mary's Lighthouse at high tide](https://commons.wikimedia.org/wiki/File:St_Mary%27s_Lighthouse_at_high_tide.jpg) by Garry Dawson and [Hoh Rain Forest at Olympic NP in WA](https://commons.wikimedia.org/wiki/File:Hoh_Rain_Forest_at_Olympic_NP_in_WA.jpg) by Jeff Hollett (jhvanwa), both CC0. The Topics backdrop uses crops and color treatments of those photos. The fixture marks and architectural linework were made for the demo.
