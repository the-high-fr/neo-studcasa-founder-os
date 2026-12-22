# NEO x StudCasa — protected V4 demo
Vercel project framework: Other, output directory public. Deploy as a protected preview first.
Set sensitive environment variables NEO_DEMO_PASSWORD (shared demo password) and NEO_SESSION_SECRET (random >=32 characters). No secrets committed. Leave NEO_PUBLIC unset. Fail-closed if either required secret missing. Redeploy after setting the variables.
When the owner approves a genuinely public release, set NEO_PUBLIC=1 and redeploy. Remove noindex separately only when indexing is desired.
The V4 HTML is embedded exclusively inside the serverless function; no raw HTML is published in public/. Login cookie is signed, expires after 8 hours, Secure, HttpOnly, SameSite=Lax. Changing the password invalidates old cookies. Test the live preview, including direct route /api/index and /index.html, before domain assignment. Password sharing is only for a fictional demo with no private data; use platform rate limiting if accessible and individual authentication for production. Vercel usage/plan eligibility must be checked before release.
Domain requested: neo.digithink.me; set the exact CNAME recommended by Vercel in OVH, preserve all other records.

## V5 builder prototype
Open /v5 on a configured preview, or docs/NEO-V5-demo.html locally. See docs/IMPLEMENTATION.md for architecture, limitations and production launch gates. No live AI or payments.
