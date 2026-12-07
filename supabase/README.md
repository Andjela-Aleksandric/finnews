# FinNews portfolio cloud storage

The web app is served as a static GitHub Pages site, so it cannot store private cross-device portfolios by itself. This Supabase Edge Function stores only client-side encrypted blobs.

## One-time setup

1. Create a Supabase project.
2. In the Supabase SQL Editor, run `migrations/202611130001_saved_portfolios.sql`.
3. Set optional function secrets if needed:
   - `ALLOWED_ORIGINS` (default `https://andjela-aleksandric.github.io`, comma-separated exact origins).
   - `PORTFOLIO_SALT_PEPPER` (random secret string used to derive deterministic synthetic salts on `lookup`).
4. Deploy the Edge Function:
   ```sh
   supabase login
   supabase link --project-ref YOUR_PROJECT_REF
   supabase functions deploy portfolios
   ```
5. In the FinNews GitHub repository, set Actions variables:
   - `SUPABASE_URL`
   - `SUPABASE_ANON_KEY`

## Security model

- CORS is restricted to `ALLOWED_ORIGINS` (defaulting strictly to the GitHub Pages origin). Disallowed origins receive HTTP 403 without CORS headers.
- `lookup` always returns HTTP 200 with a 16-byte Base64 `salt` whether the profile exists or not, preventing profile name enumeration.
- `load` returns HTTP 401 with the same message for both missing profiles and wrong passwords.
- The browser derives separate encryption and verification keys via PBKDF2-SHA-256 (600,000 iterations) and encrypts the payload with AES-256-GCM before upload.
- Portfolio state is held only in session memory in the browser and never written to `localStorage` or cached by the Service Worker.
- Free-tier Supabase projects pause after 7 days of inactivity. The web app reports this clearly instead of appearing empty.
