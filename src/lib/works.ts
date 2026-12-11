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

export async function getPage(lang: Lang, name: 'home' | 'about') {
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
