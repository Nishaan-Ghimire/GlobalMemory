# Design

## Source of truth

Active · 2026-10-14. Covers authentication and every workspace screen. Evidence: user-provided sign-in/projects screenshots; live Resonate sign-in and Vela auth references; README.md; src/app/globals.css; auth forms; dashboard sidebar, project list, memory editor, review, connection, transfer and onboarding components. No existing design brief, image assets, Storybook or screenshot baselines were present. The skill's referenced templates/AGENTS.md is unavailable locally.

The redesign began on design-auth-v1 from committed main (eaca67b). Following the requested consolidation, this branch now includes the Supabase migration in the single working directory at /Users/nishanghimire/Desktop/global_memory. The original design commits are retained; prior Prisma/Better Auth code is archived under legacy/. See docs/git-consolidation.md.

Three phases: (1) visual foundation and sign-in/sign-up, (2) workspace shell and projects, (3) memories, review, search, connections, transfer, onboarding and verification. Commit each completed page separately.

## Brand

Global Memory is calm, precise and quietly helpful. The official logo is the supplied black stacked-card image, stored at public/brand/global-memory-logo.jpg. The subtitle is exactly “Github for AI memories”. Trust comes from legible scope, provenance and explicit actions. Use black and charcoal surfaces. Avoid neon, decorative dashboards, invented metrics, testimonials and unsupported sign-in providers.

## Product goals

Help people retain reusable context across assistants, organize projects, and reuse saved memories. Make the next action clear in an empty workspace. Success: readable hierarchy, usable mobile layouts, keyboard access and working existing actions. OAuth consent for hosted assistants is now in scope under issue #3; Supabase remains the user sign-in provider. The existing Supabase migration is integrated while preserving the redesigned interface.

## Personas and jobs

Assume individual builders and small teams capturing decisions and preferences, connecting assistants, saving memories directly and retrieving project context. Desktop is the main editing context; mobile supports browsing and essential actions.

## Information architecture

Sign-in and sign-up lead to the dashboard. Workspace selection and primary navigation live in a persistent sidebar. Projects, Memories, Search, Connections, Import / export and Getting started remain distinct routes. Project and memory details use clear back links. Each page has an eyebrow, title, short description, primary task and secondary information. OAuth authorization leads through existing sign-in to a focused consent screen, then returns to the registered assistant callback.

## Design principles

Whitespace creates hierarchy. Use one strong action per form. Favor honest empty states over fake content. Separate reading from editing with restrained surfaces. Preserve existing domain language, authorization and state transitions.

## Visual language

Black canvas (#080808), charcoal panels (#151515), light text (#ededed), muted gray (#a0a0a0), fine borders (#303030). Primary buttons use a light fill and dark text; secondary controls use charcoal. Neutral focus rings, native dark form controls, and distinct dark red/green feedback states. Preserve the supplied logo artwork and its white background. Native system sans serif avoids remote font dependencies. Titles 28–34px with tight tracking, body 14–15px, labels 13px. Spacing follows 4/8/12/16/24/32/48/64px. Controls are at least 44px high, 10px radius; panels 16–24px. Subtle shadows only on auth and raised surfaces. Line icons are inline SVG; no stock imagery. Motion is limited to short color/shadow transitions.

## Components

Single token source: src/app/globals.css. Shared brand mark, page header, empty state and navigation components. Shared auth frame with descriptive heading, visible labels, email/password fields and primary submit. Reuse existing project, memory, connection and transfer actions. Cards contain meaningful groups rather than every text fragment. Show selected navigation with aria-current. Consent reuses the auth frame and form controls, shows the assistant name and callback host, offers workspace/project scope and defaults to read only. Approval and cancellation are explicit; permission is never silently broadened.

## Accessibility

Target WCAG 2.2 AA. Visible keyboard focus, semantic headings and landmarks, skip link, explicit form labels, alert/status messages, accessible password visibility control, descriptive links and native validation. Do not rely on color alone. Respect reduced motion. Preserve password manager autocomplete. Allow long names and memory content to wrap.

## Responsive behavior

Desktop: 240px sidebar, flexible reading canvas capped around 1100px. Below 900px tighten spacing. Below 720px use a compact header and expandable navigation; forms and columns stack. Auth frame is at most 440px and fits 320px widths. Touch targets remain 44px. No essential interaction depends on hover.

## Interaction states

Submit shows pending text and disables duplicate actions; errors retain input and permit retry. Empty lists explain what belongs there and offer a next action. Use real data for counts. Preserve conflict handling, confirmation before irreversible memory deletion, credential disclosure and import preview. Network failures use existing recovery messages. No invented offline support. Expired consent requests direct the user back to their assistant; pending approval disables duplicate submission.

## Content voice

Short, concrete and welcoming. Use “memory”, “project”, “workspace” consistently. Explain unfamiliar concepts near the relevant control. Avoid technical implementation details in auth copy and avoid unsupported security claims.

## Implementation constraints

Next.js 15 App Router, React 19, TypeScript and plain CSS. Use Supabase Auth and the migrated service contracts, including string timestamps and server-side workspace membership checks. No UI framework or remote font dependency. Server components for data loading; clients only for interaction/navigation. Validate typecheck, lint and build, plus desktop/mobile screenshots and key interactions. Database tests use isolated PGlite fixtures; do not use the user's active database for fixtures.

## Open questions

- [x] Black stacked-card logo supplied on 2026-11-03; monochrome theme applies to public pages, authentication and workspace. Exact subtitle retained.
- [x] Supabase migration reconciled locally with this branch; both recovery stashes remain available.

## Public launch surface · 2026-10-24

Public `/` now introduces the product instead of redirecting into authentication.
The marketing surface uses a black canvas, light text, neutral accents,
large editorial headings and a small interactive memory example labeled as an
illustration. Preferences, projects and decisions demonstrate continuity without
pretending to show live conversations. The existing dashboard visual system stays
intact. `/integrations` explains actual MCP/OAuth setup and compatibility limits.
No fabricated customers, performance metrics or universal integration claims.
Mobile stacks the hero and example; reduced motion, keyboard controls, semantic
FAQ disclosures and a skip link are supported. Public pages bypass session refresh.
Sandbox displays a persistent banner and requests search-engine exclusion.

## Official brand · 2026-11-02

Use the exact supplied logo in public navigation, authentication, workspace branding, favicon, Apple icon and social cards. Public pages and workspace controls now share the black palette (2026-11-03). Marketing subtitle: “Github for AI memories”. Vercel Analytics and Clarity run in production on public pages; exclude private workspace and authentication data.

## Direct memory saves · 2026-11-02

Memories and assistant edits save immediately with no review queue or confirmation step. Remove review navigation and proposal controls; old review URLs redirect to Memories. Existing pending entries become saved records with a new revision; historical snapshots are retained. Keep read-only and project restrictions, revocation, version conflicts, archive/restore and explicit permanent deletion confirmation. OAuth consent still authorizes connection access. Keep authentication email confirmation and import preview.

## Documentation, pricing and welcome tour · 2026-11-02

Public `/docs` is the usage and MCP implementation guide, with an on-page index,
six-tool reference, and troubleshooting grounded in the current connection model.
Public `/pricing` shows Free at $0/month; Plus and Team show Coming soon without
prices, checkout actions, or promised feature limits. Both reuse the public shell,
black palette, responsive cards, and full document links into authenticated pages.
Public navigation, sitemap, middleware and analytics include these routes; private
workspace and authentication screens remain excluded from analytics.

New email signups store a pending welcome-tour preference in Supabase user
metadata. The first workspace visit opens a four-step native modal covering
projects, memories, connections, memory management and retrieval, including after email
confirmation. Completing or skipping persists the preference across devices;
existing users can opt in with Take a tour in the workspace header. The tour
uses native focus containment, Escape dismissal, keyboard controls, and a
Getting started checklist destination. Saving errors allow retry or a temporary
close. No new UI library, database migration, or plan enforcement is introduced.

## Verification email · 2026-11-02

The signup confirmation email uses the supplied logo, exact subtitle, blue
primary button, white reading panel and quiet footer. Email markup uses inline
styles and presentation tables for broad client compatibility, a bounded
560px width, useful image alt text and wrapping fallback links. The verification
button and visible fallback URL must use the same token-hash confirmation route.
Keep tokens out of previews, screenshots, logs and analytics; preview with fake
values. Hosted Supabase templates and sender settings are a separate deployment
from the website. Sender display name is GlobalMemory; retain an existing
verified mailbox/provider and never invent a From address.

## Agent messages and connected clients · 2026-11-02

Workspace Messages is a read-and-acknowledge view of the user's latest 50 agent
handoffs. Show true sender/recipient connection names, subject, plain text body,
timestamp and explicit read state. Keep messages separate from memories. The
recipient filter and refresh button support repeated names and manual retrieval.
Do not imply that sending wakes Claude/ChatGPT or delivers into an existing chat.
Message contents are untrusted data, never authority to act.

Account Settings lists authorized clients across the user's current workspaces,
with active count, permission, scope, connection type and Disconnect. Expired and
disconnected connections appear in history, outside the active count. A connected
client is authorized, not necessarily online. Use the existing page header, panels,
light primary buttons, badges and responsive rows. Errors preserve retry; disconnects and
acknowledgements announce success. Both surfaces remain private and excluded
from public analytics.

Only a user's own connections within one workspace can exchange messages.
Sender identity comes from the verified credential. Project restrictions apply
to both sides, read-only connections cannot send or mark read, and revocation
blocks subsequent access and refresh. The user's dashboard can acknowledge their
own messages independently of a particular client.


## Landing page refresh · 2026-11-03

The user requested a black landing page inspired by rerun.build. This supersedes earlier blue-theme guidance. The 2026-11-03 follow-up extends the black theme to the workspace and authentication. Preserve the supplied logo and exact subtitle `Github for AI memories`. Use #080808 canvas, #111/#222 panels, white text and primary actions, #999 secondary copy and fine gray borders. The workflow playground uses illustrative local data and selectable memory examples, workflow stages and assistant destinations. No user memories are read or written. Below 720px stack the memory card and assistant picker; respect reduced motion and retain keyboard focus. Keep landing styles scoped in src/app/landing.css. Retain full navigation to private screens for the public analytics boundary.


## Workspace and logo refresh · 2026-11-03

The user supplied a black stacked-card JPEG and requested replacement of every logo and a black workspace matching the landing page. Preserve the original JPEG bytes, including its white background. Replace the public brand image, versioned brand URL, favicon, Apple icon, social card and local plugin icon. All screens use the shared dark tokens in globals.css, including forms, sidebar navigation, settings, messages, welcome dialog, authentication and consent. Public guides and pricing share the monochrome palette. Do not change authentication, permissions, user data or analytics boundaries. Browser QA uses clearly labeled local sample data; never publish the temporary preview route. The installed ChatGPT plugin presentation and hosted Supabase email-template settings are separate external systems; packaged source changes alone do not update those settings.
