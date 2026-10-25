# GlobalMemory search and answer visibility

Status: 2026-10-25. These changes are prepared for sandbox acceptance; search indexing requires the production release. No ranking or AI citation is guaranteed.

## Implemented in this feature

- Public, server-rendered explanation of shared AI memory with concrete answers and an actual ChatGPT → confirmation → Claude example.
- Individual ChatGPT, Claude, Gemini and Grok setup pages with eligibility, permissions, explicit verification status and official sources.
- Unique titles, descriptions and canonical URLs; site identity, SoftwareApplication and visible FAQ structured data; social preview image.
- Production sitemap includes the public guides. Crawlers can reach public pages; dashboard, Auth, API, OAuth and MCP paths remain excluded. Sandbox sends noindex and has no production sitemap entries.
- No fabricated reviews, ratings, customer counts or compatibility claims. No private memory content in public pages or structured data.

## Owner actions after the production release

1. Add the `globalmemory.io` Domain property in Google Search Console: https://search.google.com/search-console . Complete its DNS verification using the exact TXT record Google provides in Vercel DNS. A Search Console account is needed for this step; do not post login credentials.
2. Submit https://globalmemory.io/sitemap.xml . Use URL Inspection to inspect the home page, /shared-ai-memory and the assistant guides. Request indexing once for newly published pages; monitor indexing reasons instead of repeatedly resubmitting.
3. Add the domain to Bing Webmaster Tools (https://www.bing.com/webmasters/) or import the verified Search Console property. Submit the same sitemap.
4. Record a real 60–90 second demo: ChatGPT proposes a preference → you confirm it → Claude retrieves it. Publish the video and a factual written walkthrough linking to the relevant guide. Repeat for Gemini and Grok only after successful tests.
5. Establish consistent GlobalMemory naming, description and URL on your founder profile and relevant project profiles. Share useful demonstrations in communities that allow them. Ask early testers for permission to publish specific, accurate examples; avoid buying links or inventing endorsements.
6. Recruit a small group of real users and note where connecting, confirmation or retrieval fails. After their consent, turn recurring use cases into original guides (for example sharing project decisions between two assistants). Publish only pages with a distinct useful answer, not bulk keyword variants.
7. Review Search Console weekly: non-brand search queries, indexed pages, impressions, clicks and conversion to a working connection. Track referral visits from AI tools when your analytics setup permits it. Test a fixed set of prompts monthly and record citations; outputs vary by account and time.
8. After integration acceptance, prepare and submit a public ChatGPT plugin listing and appropriate assistant directories. Submission/review and public publication are separate from private OAuth connections. Open-source publication remains a later explicit release.

## First content priorities

- “How to share memory between ChatGPT and Claude” — lead with the tested sequence and link to setup pages.
- “Use the same AI context across multiple accounts” — show separate connections pointing to one GlobalMemory workspace.
- “Read-only versus memory proposals” — explain permissions, review and archiving accurately.
- Gemini/Grok guides — update with verified setup screenshots, account eligibility and common errors once tested.

Use original examples, legible screenshots with secrets and private data removed, and internal links to the setup guides. Update existing pages when behavior changes. Search intent and demonstrated usefulness matter more than repeating keywords.

## Official guidance

Google states that its normal SEO practices apply to AI Overviews and AI Mode; there is no special AI schema or required AI text file, and indexing/citations are not guaranteed: https://developers.google.com/search/docs/appearance/ai-features . Clear crawlable text, helpful original evidence, internal links, page experience and structured data that matches visible content are the foundation. The FAQ markup here describes visible answers; it is not a promise of FAQ rich results.
