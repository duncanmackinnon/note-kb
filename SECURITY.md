# Security Policy

## Reporting a Vulnerability

If you discover a security vulnerability in Note KB, please report it privately through GitHub Security Advisories for this repository rather than opening a public issue.

When reporting, please include:

- A description of the vulnerability and its potential impact.
- Steps or a minimal proof of concept to reproduce the issue.
- Any suggested remediation if known.

## Security Boundaries in Note KB

- **Session signing**: Browser and API workspace isolation uses an HTTP-only HMAC-SHA256 signed `nkb_session` cookie. `NOTE_KB_SESSION_SECRET` is required in production (`NODE_ENV=production`) and fails closed if unset.
- **Tenant isolation**: All cloud Postgres workspace queries and mutations (`nkb_courses`, `nkb_lectures`, `nkb_ink_pages`, `nkb_course_knowledge`, `nkb_mastery`, `nkb_study_events`) are scoped by `workspace_id`, and account sign-in/registration only claims unowned guest workspaces.
- **Upload & URL trust boundaries**: Remote asset registration and cleanup only accept HTTPS Vercel Blob URLs scoped under `/workspaces/<workspaceId>/<lectureId>/` matching the configured store prefix.
- **Secrets management**: API keys (`DATABASE_URL`, `BLOB_READ_WRITE_TOKEN`, `NOTE_KB_SESSION_SECRET`, `OPENAI_API_KEY`, `GOOGLE_GENERATIVE_AI_API_KEY`, `SONIOX_API_KEY`, `VOYAGE_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `TEMPORAL_API_KEY`) must stay server-side and never be prefixed with `NEXT_PUBLIC_`.
