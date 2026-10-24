# Private sandbox plugin

`globalmemory-sandbox` is a portable Agent Plugins package for private testing,
not a public listing. It targets only sandbox.globalmemory.io and defaults to
read-only OAuth. Source tool contracts are verified; real account linking must
be tested before claiming the integration is available.

Prerequisites: sandbox migrations, publishable Supabase key, OAuth cookie secret
and the exact ChatGPT callback registered under `global-memory-chatgpt`.
If the host supplies a different callback, register that exact URI first.

Package only this directory into a ZIP with one enclosing plugin directory.
Never include `.env`, connection credentials, backups or user data. Import/save
through the host's private plugin flow. Each user must authenticate and consent.
Production needs a separately reviewed package with the production endpoint and
its own registration. Do not redirect the sandbox plugin to production silently.
