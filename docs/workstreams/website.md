# Website & Profiles workstream
Read README.md first.

## Source files
- public/index.html — canonical site; root index.html is generated
- public/assets/profile-ecosystem.js and .css — profile/settings renderer
- scripts/build.js and scripts/build_standalone.js — regenerate synchronized outputs
- public/assets/profile-page.* — legacy profile assets; avoid reintroducing conflicting renderers

## Routes
/profile: owner profile; /u/:username: privacy-controlled public profile.
/theme: appearance only; /settings: account settings.
/profile/setting and /profile/setting/privacy: profile settings and privacy.
Legacy aliases may exist; preserve working links while normalizing navigation.

## Rules
Use white/lavender reference, real data and accessible responsive controls. Owner and visitor share one renderer. No profile editing controls for visitors. Theme highlights only on /theme. Settings link stays at bottom of sidebar. Profile asset URLs are versioned by their content in build.js so HTML and cached assets match. Coordinate shared certificate rendering with Certificates.

## Known regression
Sidebar initialization previously crashed because Settings is an anchor, not a button. Regression test: tests/sidebar_startup.test.js. Avoid assumptions that every sidebar entry is a button.

## Loading and Hackathons navigation — 10 December 2026
The app HTML previously contained its hero image and duplicate profile source, delaying the main navigation while the response downloaded. Production reads reproduced incomplete HTML/connection resets; the browser remained in the loading state with no active app view. Reusable profile CSS/JS now use content-versioned URLs and the unchanged hero image is a cacheable WebP asset. The normalized HTML shrank from 974,704 to about 654,000 bytes (33%); comparison gzip output shrank from 298,617 to about 161,000 bytes. These are payload measurements, not a claim of a measured user loading-time percentage. Remote font CSS no longer blocks initial rendering.

Direct `/hack` entry displays its static event content during startup. Menu links retain native navigation when a target is unavailable or app initialization fails, and invalid view names cannot clear the current page. Winner artwork is preserved; orbit and card particle rendering is capped at 30 fps and stops when hidden, offscreen or dismissed. Card particle budgets are bounded. One shared live stream replaces two duplicate connections, pauses in hidden tabs and refreshes snapshots on return. The hidden Innovative certificate sample is lazy-loaded and decoded asynchronously, deferring its 1,191,930-byte image until its view is needed.

Validation: 32 targeted navigation/performance/auth/certificate/sidebar checks, the production build, script syntax and HTML synchronization passed. The local browser loaded `/hack` and verified Dashboard → Compete → Hackathons displays the event cards. Source work is isolated from the shared checkout and release proceeds through the normal PR/Cloudflare workflow. Production network delivery must be rechecked after deployment; no account, certificate or eligibility records are changed.

## TATVA email entry — 1 December 2026
The main `/my-certificate` view starts with “Enter your registration email to access your TATVA certificate.” It mounts only the sample template until the user submits an email. Matching verified-account ownership remains enforced; a claim submitted before sign-in can resume after that same email signs in. Reopening the page or changing accounts resets the preview, and older account responses cannot restore it.

Only a submitted ineligible claim replaces the prompt with “We couldn’t find an eligible TATVA registration for this email. Apply below to join the event.” The existing Google Forms application link is bold red, with a lighter red for the dark theme. Standalone certificate workspaces retain their usual loading behavior. Fifteen targeted page/workspace/proxy checks and the production build passed. Release is prepared for the normal Cloudflare rollout and must be verified on the hosted page. No registry, eligibility, account or certificate records are changed.

## Profile layout — 28 November 2026
Implementation ffac66f ([PR #51](https://github.com/RujulaSharma/devharbour.in/pull/51)) removes the dashboard side panel whenever the owner or public profile view is active. The content uses a single full-width page column; its own About, Skills, Links and Developer Identity cards remain part of the profile. The panel backdrop and greeting are hidden, and mobile profile navigation has four working destinations without the panel-opening Menu button. Other views automatically retain their normal sidebar and its saved expanded/collapsed state.

Validation: existing sidebar startup regression, production build, synchronized generated HTML and diff checks passed. Release proceeds through the PR's Cloudflare Pages deployment checks; rendered browser verification was initially unavailable because the browser window could not be read. No account, certificate or eligibility data is changed.

## Latest handoff — 27 November 2026
Account-list follow-up, implementation b177d7b: audited all 396 accounts and prepared the explicitly requested private workbook in ignored private storage. There are 381 verified accounts, 344 eligible event registrations and 322 currently available valid certificates across 316 accounts. No duplicate account emails or conflicting certificate owners were found. Two historical valid records belong to registrations currently marked ineligible; both are excluded from profiles and the private list, and live download requests were denied. No account, registry or historical credential rows were altered by this audit/export.

Profile overview counts now use the same valid-status, verified account email, explicit ownership and event eligibility projection as the certificate list. Regression coverage includes withdrawn eligibility, conflicting owners, revocation and attempted cross-account query selection. All 33 selected tests passed, as did a production frontend build in an isolated directory to avoid the concurrent identity-page edits. Cloudflare reports a successful b177d7b deployment. Live authenticated checks for both historical ineligible cases returned matching eligible lists/counts, hid the ineligible IDs and rejected their downloads, confirming the backend correction is active. Browser deployment-status inspection was unavailable for this follow-up; release verification used live API behavior. Private workbook validation checks all account identifiers and certificate associations; no names/emails/credentials are copied into guides or Git. No email notifications were sent.

Implementation 4aea913 provisions persistent profiles for existing accounts, retains their saved location and safe GitHub/portfolio links, and recovers a missing profile on first read. Account names, bios, avatars and membership dates continue to come from the existing account record. Existing profile edits and explicitly cleared links take precedence. New profiles are private; discovery, recruitment and sensitive sections remain opt-in. New signups also retain their supplied location.

Authenticated owner overview/certificate requests synchronize both approved event namespaces through server/profile/certificates.js. Orcathon uses its approved registration name; Innovative retains its original-signup-name and Gmail Google-session requirements. Existing IDs and revocations are preserved. Public reads never issue certificates. Certificates updated its Innovative-only guard test in 9a3b38b to allow an independently eligible Orcathon credential.

The authorized production maintenance run created 385 missing profiles: all 396 accounts now have a profile. It issued 50 additional eligible Innovative certificates. Of the 18 remaining eligible accounts without a certificate, 4 need email verification, 4 need a qualifying sign-in, and 10 have no recorded original signup name and require support verification. No eligibility lists were expanded. Private pre-run snapshots and verification results are in ignored private storage; no identities or credentials belong in this guide. Comparisons confirmed all prior profiles/certificates, account rows, user settings and XP records unchanged.

Maintenance: node scripts/backfill-profiles.cjs previews missing profiles; add --certificates to preview certificate readiness. --apply performs the idempotent backfill using the existing configured database. It prints aggregate counts only.

Validation: 45 tests passed, including real PostgreSQL JSON/timestamp/batch behavior via isolated PGlite, account recovery, both event certificates, concurrent reads, original names, revocations, ownership, public privacy and sidebar startup. One separate loopback PostgreSQL integration test was skipped because its database was not configured. Production build and diff checks passed.

Deployment: 4aea913bd9aecd0a055010fc1fc60296d8806fdd is pushed to main. Cloudflare Pages reports success; Render identifies it as the successfully deployed live commit (dep-dc492vd9el5s73b8ljbg). Authenticated live checks for newly backfilled accounts with two, one and zero certificates returned 200, matched saved details and credential IDs, kept private profiles inaccessible to anonymous visitors, and returned private/no-store headers. Anonymous owner-certificate requests returned 401. Existing Vercel account blocking and Supabase Preview migration-history mismatch remain unrelated deployment-check failures; the active Cloudflare/Render services were verified.
