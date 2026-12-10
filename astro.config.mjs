// @ts-check
import { defineConfig, fontProviders } from 'astro/config';
import react from '@astrojs/react';
import keystatic from '@keystatic/astro';
import sitemap from '@astrojs/sitemap';

// Keystatic admin (/keystatic) only runs under `astro dev` in local mode.
// The production build stays 100% static (no adapter) for Cloudflare Pages.
// To switch Keystatic to GitHub mode later, see README「切換到 GitHub 模式」.
const isDev = process.argv.includes('dev');

export default defineConfig({
  site: 'https://oxydesigns.com',
  output: 'static',
  trailingSlash: 'ignore', // Keystatic's admin + API use slash-less URLs in dev
  build: { format: 'preserve' }, // keeps 404.astro -> 404.html (Cloudflare Pages per-folder 404)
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
    ...(isDev ? [react(), keystatic()] : []),
  ],
});
