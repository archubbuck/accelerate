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

## Sydnie campaign preview

Set `SITE_ID=sydnie` and `SITE_PRESET=sydnie` on the Preview environment with a separate PostgreSQL database. The preset seeds the campaign's first content release. The identity, colors, office, tagline, portrait crop, poster, homepage issue summaries, donation link, and disclosure can be edited through the workspace. Facebook Page authorization is a separate site setting.

The campaign copy and poster are based on the [Sydnie Hutchinson campaign site](https://sydniehutchinsonnchouse.com/). The hero portrait is a crop of the campaign poster and can be replaced with a standalone original in the workspace.

## Fixture media

The posters use [St Mary's Lighthouse at high tide](https://commons.wikimedia.org/wiki/File:St_Mary%27s_Lighthouse_at_high_tide.jpg) by Garry Dawson and [Hoh Rain Forest at Olympic NP in WA](https://commons.wikimedia.org/wiki/File:Hoh_Rain_Forest_at_Olympic_NP_in_WA.jpg) by Jeff Hollett (jhvanwa), both CC0. The Topics backdrop uses crops and color treatments of those photos. The fixture marks and architectural linework were made for the demo.

## Verify a Facebook Page feed in Preview

1. Set up a development-mode Meta app and a dedicated, publicly visible Facebook test Page with unrestricted visibility. The tester needs a role on the Meta app and permission to manage the Page. Configure Facebook Login with the exact redirect URI `https://<preview-branch-domain>/api/facebook/callback`. The connection requests `pages_show_list` and `pages_read_engagement`. If using a Facebook Login for Business configuration, choose a user access token, select those permissions, and set `FACEBOOK_LOGIN_CONFIG_ID` to the configuration ID.
2. Give the Preview branch its own PostgreSQL database and set the usual hosted environment variables, including `SITE_URL` with the stable Preview branch origin. Set `FACEBOOK_APP_ID`, `FACEBOOK_APP_SECRET`, `FACEBOOK_TEST_PAGE_ID` and a dedicated `FACEBOOK_TOKEN_KEY` (64 random hexadecimal characters) in that branch's environment. Keep the app secret and encryption key server-side.
3. Sign in to the workspace as owner, open **Social updates**, select **Connect Facebook**, and approve the dedicated Page. The server verifies the Page and reads its recent published posts. Enable **Show Facebook posts when available**, save the draft, inspect Preview, and publish once. Imported cards show the Page name, date, caption and source link. The existing manual cards serve as the fallback.
4. For unattended Preview verification, have an external scheduler call `GET /api/facebook/sync` every five minutes using `Authorization: Bearer <FACEBOOK_SYNC_SECRET>`. The secret must have at least 32 characters. If the branch has Vercel Deployment Protection enabled, the scheduler also needs the authorized standard automation bypass header. Vercel Cron targets Production deployments. Without an external Preview scheduler, visiting the published Preview homepage starts a due sync after rendering and a subsequent visit displays the refreshed snapshot.
5. Publish a uniquely identifiable public post to the test Page. Verify that the homepage shows exactly one card with its matching source link within 15 minutes under scheduled polling, without a new CMS publish or manual sync. Then verify an edit, removal, and the manual-card fallback after disconnect.

The test integration is configured for one Page per deployment. It keeps a recent 20-post snapshot and displays up to six text cards, including links to posts with attachments. Provider failures preserve the most recent verified snapshot for up to 24 hours. Verify the app's permissions and Meta data requirements before using this with customer accounts.

### Enable instant Facebook updates

Set a Preview-only `FACEBOOK_WEBHOOK_VERIFY_TOKEN` of at least 32 random characters. In the Meta app, subscribe the **Page** webhook object to the **feed** field. Use `https://<preview-branch-domain>/api/facebook/webhook` as the callback URL and use the same value for the verify token.

Add `pages_manage_metadata` to the app. If using a Facebook Login for Business configuration, add it to that configuration as well. In **Social updates**, reconnect only the test Page to grant the new permission, then choose **Enable instant sync**. The route verifies Meta's signature, accepts events only for the configured Page, and immediately fetches eligible posts from Graph. Existing published feed settings do not require another publish. Keep periodic reconciliation available for delivery delays.

### Campaign issues and updates

Campaign layouts expose `/issues` and `/updates`. The first three included topics with summaries appear on the homepage. Issue anchors use each topic's persistent ID. Editors can feature an included manual post in Social updates. The homepage shows that post and the two newest distinct posts. The archive orders the complete published manual collection and the latest available Facebook posts by date.

For a campaign, sign in as owner and open **Social updates**. In **Meta app settings**, copy the callback URL into the Meta app’s valid OAuth redirect URIs, then save the Page ID, App ID, App Secret, and optional Facebook Login configuration ID. Select **Connect Facebook** and authorize the selected Page. Connection makes Page posts appear on the site without publishing the content draft. Older environment-configured deployments can still use `FACEBOOK_PAGE_ID` or `FACEBOOK_TEST_PAGE_ID`. The signed webhook refreshes the stored feed, eligible page requests trigger the throttled fallback sync, and a visible open campaign page checks for changes every 30 seconds. The archive continues to show the last successful Facebook snapshot for up to 24 hours during a sync interruption. Live delivery timing depends on the Page, webhook delivery, and whether the viewer's tab is active.

### Get involved

The campaign layout uses the contact from Header. In Get involved, editors can add an approved volunteer signup URL, official voter resources, and optional events. Events accept either dates or ISO timestamps with a UTC offset. All-day end dates are inclusive in the editor. Published events can include an RSVP destination and download an iCalendar file. The campaign site sends visitors to the approved signup provider for the form, confirmation, and submission handling.

Use the **Settings** gear in the public footer to sign in to the existing workspace. The homepage shows issue summaries and short update excerpts. Full policy statements and commitments are on Issues, and full updates are on Updates.
