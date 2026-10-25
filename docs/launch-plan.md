# GlobalMemory launch plan

Owner: GlobalMemory founder. Technical execution: this repository and its staged
release workflow. This document records the remaining launch gates, not a claim
that the product or every client is ready.

## Current milestone: private early access

The landing page and connection guides are deployed to sandbox.globalmemory.io.
Production release waits for manual sandbox acceptance. `develop` integrates
feature PRs; `sandbox` is the release candidate; `main` is production.

### Before inviting users

- [x] Finish sandbox database initialization and exact Auth callback configuration.
- Configure production OAuth and the canonical globalmemory.io origin; existing
  tokens bound to the old domain require reauthorization.
- [x] Verify two distinct GlobalMemory accounts cannot access each other's memories.
- Complete real ChatGPT and Claude OAuth flows (#6, #7); record exact callback
  URIs/client settings. Test shared confirmed memory across two assistant accounts.
- Verify write proposals, review, version conflicts and immediate revocation (#8).
- Configure transactional email, recovery, monitoring and distributed abuse limits.
- Test a backup restore into an isolated project. Document recovery ownership.
- Provide accurate privacy, retention/deletion, support and terms information before
  public launch; obtain owner/legal review of those business commitments.
- Resolve GitHub protection-plan limitation and configure deployment credentials.

### First users (after acceptance)

Start with a small cohort of builders who already switch between assistants.
Offer a clear workflow: save one preference → connect two tools → retrieve it in
both → review a new suggestion. Measure sign-up, first confirmed memory, first
successful retrieval, second connection and return usage, without capturing memory
content or credentials. Add analytics only with an explicit data collection and
retention policy. Use voluntary feedback to find the biggest activation failure.

Prepare a short demo, accurate client setup guides, a changelog and a public status
surface before broader promotion. Outreach, posts and emails require explicit
owner authorization; no messages are sent by this plan. Do not claim verified GLM
or Gemini-web integration, universal account compatibility, or approved marketplace
listings until verified.

### Later open-source milestone

Keep the repository private until the owner chooses the release date and license.
Before publication: audit the entire Git history and fixtures for secrets/private
content, rotate anything exposed, document self-hosting and upgrades, verify a
fresh install and backup restore, establish a security-reporting process, and add
contribution and release policies. Hosted user data and operational credentials
must never ship with source. No license has been selected on the owner's behalf.

## Provisioning record · 2026-10-24

- Verified sandbox domain and first Vercel deployment:
  `dpl_4ViNqzm2TaoksXpap7HrqEc8Dcw8`, source `503177420db3393a4523c63894fdbe7fa3c2347e`.
- Supabase sandbox `xluihkgauxhelosikwca` created; a read-only query confirmed zero
  public tables before migration. Follow-up access recovered after CLI login on October 25. All three migrations
  are applied and recorded; Auth uses the exact sandbox site/callback URLs.
- Sandbox APP_ENV, MCP_PUBLIC_URL, public Supabase URL/key, separate OAuth cookie
  secret and ChatGPT public-client registration are configured. Health and OAuth
  metadata return 200; unauthenticated MCP returns 401.
- Private plugin package source is in `plugins/globalmemory-sandbox`. Saved to the
  owner's account on October 25: plugin `plugins_6adcfb2d093c81918e6f9797e6426664`,
  release `pluginrel_6adcfb2f60bc8191ab7eba307ef50ad0`. Desktop installation is reported
  by the owner. A separate ChatGPT web MCP connection was successfully tested by
  the owner, including memory submissions. Claude account linking remains pending.
  There is no public listing. See [connection diagnosis](plugin-connection-check.md).
  https://chatgpt.com/plugins/plugins_6adcfb2d093c81918e6f9797e6426664
- GitHub refused protected branches on this private repository's current plan.
  A production environment update containing self-review allowance was rejected
  by automatic approval review and was not applied. Existing approval policies
  were left unchanged. Do not use administrator bypass to promote production.


## Hosted verification · 2026-10-25

`node scripts/release/verify-sandbox.mjs` passed against the live sandbox. It creates
exactly two synthetic confirmed Auth users, uses ordinary user sessions for
workspace operations and scoped credentials for MCP, then removes its fixtures.
Verified six-tool discovery, cross-workspace denial, shared retrieval through a
second connection, read-only write denial, proposed writes, approval and immediate
revocation. Admin access is used only for fixture creation/cleanup, kept in process
memory, and never added to the app. This does not verify email delivery, browser
cookie flows, ChatGPT/Claude account linking or public marketplace approval.
