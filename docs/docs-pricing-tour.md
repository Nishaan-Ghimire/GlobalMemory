# Documentation, pricing and welcome tour

The public `/docs` guide covers the current direct-save workflow, assistant
connections, MCP implementation, six memory tools, permissions and troubleshooting.
`/pricing` offers Free at $0/month and labels Plus and Team Coming soon. There
is no paid checkout or new quota enforcement. Both routes are linked in public
navigation and the sitemap and use the existing public-only analytics boundary.

Email signup stores `onboarding_tour: pending` in Supabase user metadata. The
workspace header's WelcomeTour loads the verified browser user and opens only
when this preference is pending. Completion and Skip tour write `complete` to
that account, so the tour survives email confirmation and stays dismissed across
devices. Take a tour replays it for existing accounts. Errors retain a retry and
a temporary close action. No schema migration is needed.

Validation on 2026-11-02:

- Production build, TypeScript and ESLint.
- Full isolated test suite on production baseline: 104 tests passing.
- Browser checks: desktop and 390px mobile docs/pricing; no horizontal overflow.
- Mocked Auth browser checks: signup metadata and email confirmation message,
  tour auto-start, Next/Back, skip persistence, replay, Escape dismissal, failed
  save recovery, and persisted dismissal after reload. These checks do not
  create hosted accounts or substitute for a real signup/email delivery check.

The release is based on production commit `55dd5d9`, excluding unfinished account
settings and review-policy changes from another checkout.

## Browser connection walkthroughs · 2026-11-02

`/docs#chatgpt-web` and `/docs#claude-web` now explain the actual plugin and
custom web connector menus, OAuth registration, GlobalMemory consent, and
conversation activation. Both link to official instructions checked on this
date and to an optional provided-client form with a stable anchor. A shared
verification walkthrough covers cross-assistant retrieval and write access.
The ChatGPT source is the official custom MCP guide; Claude uses its official
remote MCP connector guide. These are documented workflows; this update does
not claim a new live third-party account integration test.
