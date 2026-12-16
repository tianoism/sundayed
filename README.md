# Sundayed

A small React, TypeScript, and Vite app with Supabase email/password sign-in. GitHub Pages serves it under `/sundayed/` using hash-based routes.

## Run locally

1. Install Node.js 22 or newer.
2. Copy `.env.example` to `.env` and fill in `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` from your Supabase project settings.
3. Run `npm install`, then `npm run dev`.

The app includes sign-in, account creation, and a signed-in home screen. When email confirmation is enabled in Supabase, account creation tells the user to check their email.

### Display options

Use **Display** before or after signing in to choose System, Light or Dark theme; a text size; one of six accent palettes; and Comfortable or Compact density. These preferences are saved only in this browser. Reset to default restores System, Standard, Forest and Comfortable.

### Local UI demo

Run `npm run dev:demo` to view seeded Admin, Head, onboarding, and signed-out screens without Supabase. Demo changes exist only in memory and reset when the page reloads. The demo adapter is development-only and is excluded from production builds.

## Deploy

1. Push this project to a GitHub repository with a `main` branch.
2. In repository **Settings → Secrets and variables → Actions → Variables**, add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
3. In repository **Settings → Pages**, set the build and deployment source to **GitHub Actions**.
4. In Supabase **Authentication → URL Configuration**, set the Site URL to the GitHub Pages site URL and allow that URL as a redirect URL.
5. Push to `main`. The workflow builds the site and deploys it to GitHub Pages.

The expected site path is `https://<owner>.github.io/sundayed/`.

## Installable web app

Sundayed includes a web app manifest and install icons. It intentionally has no service worker and caches nothing offline, so members always load the latest schedule and church data instead of seeing a stale copy.
