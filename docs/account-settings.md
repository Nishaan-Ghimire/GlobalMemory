# Account and workspace configuration

Profile (`/dashboard/profile`) edits the Supabase user metadata display name. Account settings (`/dashboard/settings`) supports email confirmation, current-password-verified password changes, reauthentication codes, and signing out all browser sessions. Connections are revoked separately.

Public `/forgot-password` requests a recovery email; `/reset-password` requires a verified session. `/verify-email` resends signup verification. Both PKCE callbacks and recovery token-hash verification are supported. Invalid/expired links lead to recovery options.

Before deploying, apply `20261026120000_workspace_configuration.sql`. This adds the default `review_sensitive` policy to existing and new workspaces. Owners can change the name and policy from Configuration. Members can inspect it. Both OAuth and API-key assistant saves/edits use the same SQL policy; read-only and project boundaries still apply. Existing proposals remain pending. Explicit archive requests and manual edits retain their previous behavior.

Review modes: `accept_all`, `review_sensitive`, `review_all`. Selective review combines assistant `reviewReason` flags (`permission_sensitive` or `ambiguous`) with conservative English text patterns, including previous content on edits. It does not guarantee detection of all private, multilingual, or ambiguous content. Choose review-all for mandatory human review.

Supabase Auth setup: allow each deployed origin's `/auth/callback`, `/auth/callback?next=/reset-password`, and `/auth/callback?next=/dashboard/settings` redirects. Keep signup confirmation and secure email changes enabled. Configure an email sender for delivery. For custom token-hash recovery templates, link to `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery`. For email changes, use the provider confirmation link or the supported `email_change` verification type. Recovery links using PKCE must be opened in the browser that requested them.

Recovery follows https://supabase.com/docs/guides/auth/passwords and https://supabase.com/docs/reference/javascript/auth-resetpasswordforemail. Email delivery and provider configuration require a hosted smoke test; isolated database tests do not send mail.
