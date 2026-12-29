import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';
import categories from './content/settings/categories.json';
import services from './content/settings/services.json';

const CATEGORY_VALUES = categories.items.map((c) => c.value) as [string, ...string[]];
const SERVICE_VALUES = services.items.map((c) => c.value) as [string, ...string[]];

const focus = z.string().regex(/^\d{1,3}% \d{1,3}%$/).default('50% 50%');

// Images are optional everywhere: a frame slot with no image renders nothing
// (inline) or a plain empty block (full), never a stand-in picture.
const image = z.object({
  src: z.string().optional().nullable(),
  src_mobile: z.string().optional().nullable(),
  alt: z.string().default(''),
  focus,
  focus_mobile: z.string().optional().nullable(),
});

// Gallery figures shared by works and journal posts (see components/LongForm).
const gallery = z
  .array(
    z.object({
      slot: z.enum(['full', 'full-whole', 'inline-m', 'inline-s', 'row-s']).default('inline-m'),
      src: z.string().optional().nullable(),
      src_mobile: z.string().optional().nullable(), // full-whole only: phone crop for <= 800px
      video: z.string().optional().nullable(), // /media/... base path; src is then the poster
      alt: z.string().default(''),
      focus,
      fit: z.enum(['cover', 'contain']).default('cover'),
      caption: z.string().optional().nullable(),
      after: z.number().default(1), // render after body section N (0 = before body)
    }),
  )
  .default([]);

// One Markdown file per work per language: src/content/works/{zh,en}/<slug>.md
// The slug (file name) is shared between languages; the switcher maps on it.
const works = defineCollection({
  loader: glob({ pattern: '{zh,en}/*.md', base: './src/content/works' }),
  schema: z.object({
    title: z.string(),
    heading: z.string().optional(), // case page h1 only, one line per line; else the title
    summary: z.string().default(''),
    hide_summary: z.boolean().default(false), // summary stays as meta description only
    order: z.number().default(99),
    year: z.number().nullable().optional(), // empty until the owner fills it in
    category: z.enum(CATEGORY_VALUES), // list lives in src/content/settings/categories.json
    client: z.string().default(''),
    brand: z.string().default(''), // optional short brand for Work index headings; falls back to client
    role: z.string().default(''),
    services: z.array(z.enum(SERVICE_VALUES)).default([]), // list lives in src/content/settings/services.json
    featured: z.boolean().default(false),
    cover: image.optional(),
    // case page title photo; cover stays the thumbnail / og:image. pale: light photo, shadow the title.
    // video: /media/... base path played over the still (src = the video's first frame).
    hero: image.extend({ pale: z.boolean().default(false), light: z.boolean().default(false), video: z.string().optional().nullable() }).optional(),
    gallery,
    // Optional 3D model (CLO 3D export, .glb) shown with <model-viewer> on the case study.
    glb: z.string().nullable().optional(),
  }),
});

// Brands: src/content/brands/<slug>.json, edited in Keystatic as「品牌 Brands」.
// Works join a brand by name (work.brand || work.client), see lib/works getBrands.
const brands = defineCollection({
  loader: glob({ pattern: '*.json', base: './src/content/brands' }),
  schema: z.object({
    name: z.string(),
    logo: z.string().optional().nullable(),
    description_en: z.string().optional().nullable(),
    description_zh: z.string().optional().nullable(),
    website: z.string().optional().nullable(),
  }),
});

const processItem = z.object({ title: z.string(), text: z.string(), image: image.optional() });

// One service page (/services/<slug>/). image.src is a path to existing work media.
const serviceItem = z.object({
  slug: z.string(),
  name: z.string(),
  intro: z.string(),
  image,
  deliver: z.array(processItem),
  steps: z.array(processItem),
  related: z.array(z.string()), // work slugs
});

// Page copy per language: src/content/pages/{zh,en}/{home,about,services}.json
const pages = defineCollection({
  loader: glob({ pattern: '{zh,en}/*.json', base: './src/content/pages' }),
  schema: z.object({
    // home
    tagline: z.string().optional(),
    headline: z.string().optional(),
    hero: image.optional(),
    statement_label: z.string().optional(),
    statement_lead: z.string().optional(),
    statement_tail: z.string().optional(),
    statement_body: z.string().optional(),
    process: z.array(processItem).optional(),
    // about
    title: z.string().optional(),
    intro: z.string().optional(),
    paragraphs: z.array(z.string()).optional(),
    services: z.array(z.string()).optional(),
    email: z.string().optional(),
    address: z.string().optional(),
    // services
    items: z.array(serviceItem).optional(),
  }),
});

// Journal: editorial posts, one Markdown file per post per language:
// src/content/journal/{zh,en}/<slug>.md (same slug in both languages).
const journal = defineCollection({
  loader: glob({ pattern: '{zh,en}/*.md', base: './src/content/journal' }),
  schema: z.object({
    title: z.string(),
    summary: z.string().default(''),
    date: z.coerce.date(),
    author: z.string().default(''),
    cover: image.optional(),
    gallery,
  }),
});

export const collections = { works, pages, journal, brands };
