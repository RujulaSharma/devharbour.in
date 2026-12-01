# Certificate response repair — 30 November 2026

The `/my-certificate` error came from parsing upstream HTML/plain text as JSON. Read-only production probes reproduced a text/plain 429 with `X-Render-Routing: hibernate-rate-limited`; direct Render requests timed out. This is evidence of Render wake-up throttling, not proof of a misconfigured Cloudflare rule.

Website & Profiles reviewed the pre-existing Certificates safe-JSON draft in an isolated checkout, with coordination explicitly authorized by the user. The repair guards API and layout parsing, keeps refresh available after initial failure, and updates the certificate script version on the main page and all three workspaces. The proxy returns uncached JSON for upstream error pages and retains challenge, retry and wake-up headers. Successful cookies, redirects, PDFs and event streams remain intact; the connection deadline is removed after headers arrive.

Only GET requests receive one bounded retry. Retry-After is respected, Render wake-up retries wait at least 45 seconds, cooldowns over 60 seconds return without retry, and verification challenges and name-saving mutations are never retried automatically. Downloads require a PDF response, preventing an HTML error page from being saved as a certificate.

Validation covers safe parsing, persistent errors, template recovery, retry limits, challenge preservation, cookie/redirect/PDF forwarding, event-stream lifetime, name mutation safety, and authentication recovery. The production build passes. Release and live verification are tracked with this implementation's pull request; the shared checkout's eligibility/profile audit and other drafts are preserved. No participant, certificate, eligibility or account records are changed by this repair.
