import { getCollection, type CollectionEntry } from 'astro:content';
import type { Lang } from './i18n';

export type Work = CollectionEntry<'works'>;

export const slugOf = (w: { id: string }) => w.id.split('/').pop()!;

export async function getWorks(lang: Lang) {
  const all = await getCollection('works', (w) => w.id.startsWith(`${lang}/`));
  return all.sort((a, b) => a.data.order - b.data.order || (b.data.year ?? 0) - (a.data.year ?? 0));
}

export type Post = CollectionEntry<'journal'>;

export async function getPosts(lang: Lang) {
  const all = await getCollection('journal', (p) => p.id.startsWith(`${lang}/`));
  return all.sort((a, b) => b.data.date.getTime() - a.data.date.getTime());
}

export const fmtDate = (d: Date, lang: Lang) =>
  lang === 'zh' ? `${d.getUTCFullYear()}.${pad(d.getUTCMonth() + 1)}.${pad(d.getUTCDate())}` : d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' });

export async function getPage(lang: Lang, name: 'home' | 'about' | 'services') {
  const all = await getCollection('pages');
  return all.find((p) => p.id === `${lang}/${name}`)!.data;
}

export const pad = (n: number) => String(n).padStart(2, '0');

/** Split rendered body HTML into sections at each <h2>. Index 0 = before the first h2. */
export function splitSections(html: string): string[] {
  const parts = html.split(/(?=<h2[\s>])/);
  if (!parts[0].startsWith('<h2')) return parts;
  return ['', ...parts];
}

export type BrandGroup = { slug: string; name: string; logo: string | null; description: string; website: string; items: Work[] };

/** Works grouped by brand (work.brand → client), joined to the brands collection
 *  by name (case-insensitive). Unlisted names still get a group (text wordmark);
 *  works with no brand go to "other". Most works first, then A–Z, "other" last. */
export async function getBrandGroups(lang: Lang): Promise<BrandGroup[]> {
  const works = await getWorks(lang);
  const entries = await getCollection('brands');
  const key = (s: string) => s.trim().toLowerCase();
  const slugify = (s: string) => key(s).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'brand';
  const groups = new Map<string, BrandGroup>();
  for (const w of works) {
    const name = (w.data.brand || w.data.client).trim();
    const k = key(name);
    if (!groups.has(k)) {
      const e = entries.find((b) => key(b.data.name) === k);
      groups.set(k, {
        slug: !name ? 'other' : e ? e.id : slugify(name),
        name: !name ? (lang === 'zh' ? '其他' : 'Other') : e?.data.name ?? name,
        logo: e?.data.logo || null,
        description: (lang === 'zh' ? e?.data.description_zh : e?.data.description_en) || '',
        website: e?.data.website || '',
        items: [],
      });
    }
    groups.get(k)!.items.push(w);
  }
  return [...groups.values()].sort((a, b) => Number(a.slug === 'other') - Number(b.slug === 'other') || b.items.length - a.items.length || a.name.localeCompare(b.name));
}
