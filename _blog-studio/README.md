# BlogStudio — multi-user development preview

This branch extends the original single-owner editor without touching the public academic site files. Keep the current Cloudflare production branch and GitHub Pages source unchanged until review.

## What is included
- Invitation-only email/password accounts, private owner-isolated drafts, author settings and membership controls.
- Hosted mode: independently branded public blog at /b/<handle>/, articles, images, RSS and sitemap. Published snapshots are separate from drafts.
- GitHub mode: a GitHub App user authorization flow, choosing an authorized personal username.github.io repository, and committing generated /blog/ files atomically. Existing owner repository is hard-limited to blog-studio-development and retains its existing academic blog template. No homepage rewrite for friends; add a Blog navigation link manually. Existing non-BlogStudio blog directories are rejected. Use a repository whose Pages deployment serves the selected default branch from its root.
- Destination and public handle are fixed after setup. Profile text/color can be changed, but the original academic template is deliberately retained. No automated existing-site migration.
- GitHub user access tokens are encrypted server-side, expire within eight hours (or sooner), and are not sent to the browser. Reconnect when expired; refresh tokens are not stored. Do not turn off expiring user tokens on the GitHub App.
- Invitations and recovery require configured Supabase email deliverability; test on the actual deployment.

## Setup (after review; no billing upgrades)
1. Use only the existing isolated BlogStudio Supabase project. Verify new signups/anonymous sign-in are disabled. Apply migrations/multi-user.sql after adding the existing owner Auth user UUID to blog_members in the transaction. Do not recreate the existing draft table; schema.sql is the original baseline only. Verify grants and policies. Set Auth Site URL and allowed redirects to the chosen BlogStudio deployment root.
2. For Cloudflare Pages, root _blog-studio, output public, no build command. Pages Functions must be enabled. Preview this branch separately. Variables: SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, BLOG_OWNER_ID. Secret: SUPABASE_SERVICE_ROLE_KEY (legacy service_role JWT, server only; never expose it to the browser). Existing GITHUB_TOKEN/BLOG_BRANCH no longer needed by this version. Hosted blog works independently of GitHub configuration.
3. For GitHub mode, register a GitHub App under the owner's GitHub account, allow installations by other accounts, repository Contents read/write only (Metadata read is required), no organization/account permission, no webhook needed. Callback URL: exact deployment origin + /github-callback.html. Enable expiring user access tokens. Configure GITHUB_APP_SLUG, GITHUB_CLIENT_ID; encrypted Cloudflare secrets GITHUB_CLIENT_SECRET and GITHUB_SESSION_SECRET (random >=32 characters). Do not send any secret in chat. Install app only on the website repo. Authorize in BlogStudio and select your repository. No installation token or personal PAT is needed.
4. Test two real invited accounts, cross-tenant access via REST, hosted publish/edit/unpublish, GitHub authorization/expiration/connect, branch safety, invitation/recovery and image handling. Test all on preview before switching production. Do not merge original website PR without approval.
5. For other personal websites this creates a blog directory, not a visual clone of their homepages. Ask authors to add a Blog navigation link in their own site. Public URLs become live only after GitHub Pages has deployed the relevant branch. The original owner requires a separate approved change to publish to main.

## Limits
Free tiers are a target, not a guarantee. Images are compressed in the browser and stored with drafts and publication snapshots in the database in hosted mode; this duplicates image storage. Monitor storage and usage. No custom domains or destination migrations yet. The demo preserves visual block editing, but is not a full rich text word processor. Sessions are memory-only on the browser; sign in again after reload. Public articles and cached copies may persist after removal. GitHub commit history retains formerly public material. Disabled members lose editor access; public previously published posts remain. Hosted posts are served via server functions, not static GitHub files. No credentials or actual private drafts stored in source.

## Tests
Run `node --test _blog-studio/tests/*.test.mjs` from the repository root. The test suite mocks external APIs, exercises isolation and published snapshots, checks GitHub commit path and OAuth state, and retains renderer tests. Real authorization, email delivery and Cloudflare preview require setup.
