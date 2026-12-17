import type { Lang } from './i18n';

/** Meta description within search-result length: whole sentences where they
 *  fit, else cut at a word / clause and end with an ellipsis. */
export function metaDescription(text: string, lang: Lang): string {
  const [min, max] = lang === 'zh' ? [30, 90] : [70, 160];
  if (text.length <= max) return text;
  const sentences = text.match(/[^.!?。！？]+(?:[.!?](?=\s|$)|[。！？])\s*/g) ?? [];
  let out = '';
  for (const s of sentences) {
    if ((out + s).trimEnd().length > max) break;
    out += s;
  }
  if (out.trimEnd().length >= min) return out.trimEnd();
  const head = text.slice(0, max - 1);
  const cut = Math.max(...(lang === 'zh' ? ['，', '、', '；', '。'] : [' ']).map((c) => head.lastIndexOf(c)));
  return `${head.slice(0, cut > min ? cut : head.length).replace(/[\s,;:，、；。]+$/, '')}…`;
}
