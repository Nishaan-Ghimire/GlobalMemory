# Brand and analytics

The official logo is `public/brand/global-memory-logo.jpg`, replaced by Nishan’s black stacked-card artwork on 2026-11-03. Preserve this artwork, including its white background. Use a black theme throughout the site, sign-in and workspace. The versioned public URL `/brand/global-memory-logo-v2.jpg` avoids stale image optimization caches; the original URL remains available for verification emails. The subtitle is exactly **Github for AI memories**.

For noteworthy features, include a suggested tweet in the delivery message. Nishan authorizes direct production deployment of verified changes for this branding and analytics release.

## Analytics

Vercel Analytics uses `@vercel/analytics/next`. Web Analytics is enabled in the global-memory Vercel project; its production script endpoint was verified on 2026-11-02. Only public pageviews are sent; query strings and fragments are removed.

Clarity uses `@microsoft/clarity` and `Clarity.init(projectId)` following https://www.npmjs.com/package/@microsoft/clarity. Set `NEXT_PUBLIC_CLARITY_PROJECT_ID` in the production Vercel environment before building. The ID is public, not a secret. Without it, Clarity stays disabled.

Both integrations run only with `APP_ENV=production`. Session replay runs only on the public landing, documentation, pricing and integration pages. Links to authentication/workspace pages use full document navigation to end replay before entering private screens. No custom user identifiers or memory content are sent. Keep this boundary when adding public routes. Clarity manages regional consent requirements according to the project's dashboard settings; this integration does not grant consent on the visitor's behalf.

Verify public script/network requests and absence on sign-in before release. Clarity dashboards may take time to show visits.
