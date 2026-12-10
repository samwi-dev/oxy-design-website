// @ts-check
import { defineConfig, fontProviders } from 'astro/config';
import cloudflare from '@astrojs/cloudflare';
import react from '@astrojs/react';
import keystatic from '@keystatic/astro';
import sitemap from '@astrojs/sitemap';

// Keystatic admin: /keystatic and /api/keystatic are the only on-demand routes,
// rendered by the Worker through the Cloudflare adapter; every page stays
// prerendered static. Storage mode is chosen in keystatic.config.ts: GitHub
// when PUBLIC_KEYSTATIC_GITHUB_APP_SLUG is set (always in builds, see below),
// otherwise local files, which only work under `astro dev`.
// See README「Keystatic：GitHub 模式」.
const isDev = process.argv.includes('dev');
// The GitHub App slug is public (not a secret). Builds (production and every
// preview) default to it, so GitHub mode is on wherever the Worker secrets exist.
// `npm run dev` stays in local mode unless .env sets the slug / storage.
if (!isDev) process.env.PUBLIC_KEYSTATIC_GITHUB_APP_SLUG ||= 'samwi-dev-keystatic';

export default defineConfig({
  site: 'https://oxydesigns.com',
  output: 'static',
  trailingSlash: 'ignore', // Keystatic's admin + API use slash-less URLs in dev
  build: { format: 'preserve' }, // keeps 404.astro -> 404.html (Cloudflare Pages per-folder 404)
  // Builds through the Cloudflare adapter: static pages go to the assets
  // directory, the Worker (worker/index.ts) handles /api/inquiry and, in GitHub
  // mode, the Keystatic routes. Dev keeps Astro's Node server (Keystatic local
  // mode writes files with node:fs).
  adapter: isDev
    ? undefined
    : cloudflare({
        configPath: './worker/wrangler.build.jsonc', // deploy config is wrangler.jsonc
        imageService: 'compile', // no runtime image transforms, so no IMAGES binding
        imagesBindingName: false,
      }),
  session: false, // no Astro sessions, so the adapter provisions no KV namespace
  // Fonts: IBM Plex Sans + IBM Plex Mono (OFL), downloaded from Google Fonts at
  // build time and self-hosted from /_astro. No CJK webfont for now: /zh/
  // falls back to system CJK fonts (IBM Plex Sans TC deferred, see README).
  fonts: [
    {
      provider: fontProviders.google(),
      name: 'IBM Plex Sans',
      cssVariable: '--font-plex-sans',
      weights: [400, 500],
      styles: ['normal'],
      subsets: ['latin', 'latin-ext'],
      fallbacks: ['system-ui', 'sans-serif'],
    },
    {
      provider: fontProviders.google(),
      name: 'IBM Plex Mono',
      cssVariable: '--font-plex-mono',
      weights: [400, 500],
      styles: ['normal'],
      subsets: ['latin', 'latin-ext'],
      fallbacks: ['ui-monospace', 'monospace'],
    },
  ],
  integrations: [
    // English is the default locale at /, Chinese at /zh/
    sitemap({ i18n: { defaultLocale: 'en', locales: { en: 'en', zh: 'zh-TW' } }, filter: (page) => !page.includes('/404') }),
    react(),
    keystatic(),
  ],
});
