// Keystatic: owner-editable content. Open http://127.0.0.1:4321/keystatic
// while `npm run dev` is running. Local mode writes straight to the repo files.
// GitHub mode (edit on the live site): see README「切換到 GitHub 模式」.
import { config, collection, singleton, fields } from '@keystatic/core';
// Category + service lists: single sources, edited via the singletons below.
// After saving new categories, restart `npm run dev` to refresh the dropdown.
import categories from './src/content/settings/categories.json';
import services from './src/content/settings/services.json';

type Lang = 'zh' | 'en';
const L = (lang: Lang, zh: string, en: string) => (lang === 'zh' ? `${zh}` : `${en}`);

const FOCUS_HINT = '主體位置「x% y%」，例如 70% 35%（0% 0% = 左上）。The subject\'s x% y% in the image.';
const focusField = (label: string) =>
  fields.text({
    label,
    description: FOCUS_HINT,
    defaultValue: '50% 50%',
    validation: { pattern: { regex: /^\d{1,3}% \d{1,3}%$/, message: '格式：70% 35%' } },
  });

const img = (label: string, dir: string) =>
  fields.image({ label, directory: `public/images/${dir}`, publicPath: `/images/${dir}/` });

const coverFields = <T extends Record<string, ReturnType<typeof fields.checkbox> | ReturnType<typeof fields.text>>>(dir: string, label = '封面 Cover（frame-full）', extra = {} as T) =>
  fields.object(
    {
      src: img('圖片 Image（橫式，寬 ≥ 2560，見 docs/media-specs.md）', dir),
      src_mobile: img('手機直式圖 Mobile portrait（選填，1:2）', dir),
      alt: fields.text({ label: '替代文字 Alt text' }),
      focus: focusField('焦點 Focus'),
      focus_mobile: fields.text({ label: '手機焦點 Mobile focus（選填）', description: FOCUS_HINT }),
      ...extra,
    },
    { label },
  );

const galleryField = (dir: string) =>
  fields.array(
    fields.object({
      slot: fields.select({
        label: '版位 Slot',
        description: 'full = 滿版展示圖；full-whole = 滿版但依原比例完整顯示；inline-m = 文字欄內說明圖 3:2；inline-s = 小圖 4:3，連續兩張自動並排；row-s = 配色小圖，連續的排成一列三欄',
        options: [
          { label: 'full（滿版 showcase）', value: 'full' },
          { label: 'full-whole（滿版原比例 · 不裁切）', value: 'full-whole' },
          { label: 'inline-m（說明圖 680 · 3:2）', value: 'inline-m' },
          { label: 'inline-s（小圖 332 · 4:3）', value: 'inline-s' },
          { label: 'row-s（配色小圖 · 三欄一列）', value: 'row-s' },
        ],
        defaultValue: 'inline-m',
      }),
      src: img('圖片 Image', dir),
      src_mobile: img('手機裁切圖 Mobile crop（選填，只限 full-whole）', dir),
      video: fields.text({ label: '影片 Video（選填，只限 full）', description: '/media/… 路徑，不含 -768.mp4 等結尾；上面的圖片當封面。見 docs/media-specs.md' }),
      alt: fields.text({ label: '替代文字 Alt text' }),
      focus: focusField('焦點 Focus'),
      fit: fields.select({
        label: '裁切 Fit',
        description: '圖表／UI 截圖選 contain（不裁切）',
        options: [
          { label: 'cover（裁切填滿）', value: 'cover' },
          { label: 'contain（完整顯示）', value: 'contain' },
        ],
        defaultValue: 'cover',
      }),
      caption: fields.text({ label: '圖說 Caption', description: '例如：[ Fig. 01 ] Pattern layout' }),
      after: fields.integer({
        label: '放在第幾段之後 After section',
        description: '0 = 內文之前；1 = 第一個小標段落之後，依此類推',
        defaultValue: 1,
      }),
    }),
    { label: '圖庫 Gallery', itemLabel: (p) => `${p.fields.slot.value} · ${p.fields.caption.value || p.fields.alt.value}` },
  );

const work = (lang: Lang) =>
  collection({
    label: L(lang, '作品（中文）', 'Works (English)'),
    path: `src/content/works/${lang}/*`,
    slugField: 'title',
    format: { contentField: 'content' },
    entryLayout: 'content',
    columns: ['title', 'year'],
    schema: {
      title: fields.slug({
        name: { label: '標題 Title' },
        slug: { label: '網址代稱 Slug', description: '中英文版本必須用同一個 slug，語言切換才對得上。' },
      }),
      heading: fields.text({ label: '案例頁大標分行（選填）', description: '只影響案例頁大標；每行一段。留空用標題。', multiline: true }),
      summary: fields.text({ label: '摘要 Summary', multiline: true }),
      hide_summary: fields.checkbox({ label: '案例頁不顯示摘要（仍用於搜尋與分享描述）' }),
      order: fields.integer({ label: '排序 Order（小的在前）', defaultValue: 99 }),
      year: fields.integer({ label: '年份 Year', defaultValue: new Date().getFullYear() }),
      category: fields.select({
        label: '分類 Category',
        options: categories.items.map((c) => ({ label: `${c.zh} ${c.en}`, value: c.value })),
        defaultValue: categories.items[0].value,
      }),
      client: fields.text({ label: '客戶 Client' }),
      brand: fields.text({ label: '品牌 Brand（選填）', description: '對應「品牌 Brands」的名稱，作品頁「全部」以品牌 logo 呈現；留空則用客戶欄位。' }),
      role: fields.text({ label: '角色 Role' }),
      services: fields.multiselect({
        label: '服務標籤 Services（可複選）',
        options: services.items.map((c) => ({ label: `${c.zh} ${c.en}`, value: c.value })),
      }),
      featured: fields.checkbox({ label: '精選 Featured（首頁與作品頁滿版展示）' }),
      cover: coverFields('works'),
      hero: coverFields('works', '案例頁主視覺 Case hero（選填；不影響列表縮圖）', {
        pale: fields.checkbox({ label: '淺色照片 Pale photo（標題加陰影）' }),
        light: fields.checkbox({ label: '白底主視覺 Light hero（標題用深色字，無陰影）' }),
        video: fields.text({ label: '影片 Video（選填）', description: '/media/… 路徑，不含 -desktop.mp4 等結尾；上面的圖片放影片首幀。見 docs/media-specs.md' }),
      }),
      gallery: galleryField('works'),
      glb: fields.file({
        label: '3D 模型 3D model（選填，CLO 3D 匯出 .glb）',
        description: 'Shown on the case study with <model-viewer>.',
        directory: 'public/models/works',
        publicPath: '/models/works/',
      }),
      content: fields.markdoc({
        label: '內文 Body（用 H2 小標分段）',
        extension: 'md',
        options: { image: false },
      }),
    },
  });

const journal = (lang: Lang) =>
  collection({
    label: L(lang, '誌（中文）', 'Journal (English)'),
    path: `src/content/journal/${lang}/*`,
    slugField: 'title',
    format: { contentField: 'content' },
    entryLayout: 'content',
    columns: ['title', 'date'],
    schema: {
      title: fields.slug({
        name: { label: '標題 Title' },
        slug: { label: '網址代稱 Slug', description: '中英文版本必須用同一個 slug，語言切換才對得上。' },
      }),
      summary: fields.text({ label: '摘要 Summary', multiline: true }),
      date: fields.date({ label: '日期 Date', defaultValue: { kind: 'today' } }),
      author: fields.text({ label: '作者 Author' }),
      cover: coverFields('journal'),
      gallery: galleryField('journal'),
      content: fields.markdoc({
        label: '內文 Body（用 H2 小標分段）',
        extension: 'md',
        options: { image: false },
      }),
    },
  });

const home = (lang: Lang) =>
  singleton({
    label: L(lang, '首頁（中文）', 'Home (English)'),
    path: `src/content/pages/${lang}/home`,
    format: { data: 'json' },
    schema: {
      tagline: fields.text({ label: '標語 Tagline（logo 下方）' }),
      headline: fields.text({ label: '主標 Headline', multiline: true }),
      hero: coverFields('home'),
      statement_label: fields.text({ label: '宣言標籤 Statement label' }),
      statement_lead: fields.text({ label: '宣言前句 Statement (first clause)' }),
      statement_tail: fields.text({ label: '宣言後句 Statement (second clause, 50%)' }),
      statement_body: fields.text({ label: '宣言內文 Statement body', multiline: true }),
      process: fields.array(
        fields.object({
          title: fields.text({ label: '標題 Title' }),
          text: fields.text({ label: '內文 Text', multiline: true }),
          image: fields.object(
            {
              src: img('圖片 Image（4:3）', 'home'),
              alt: fields.text({ label: 'Alt' }),
              focus: focusField('焦點 Focus'),
            },
            { label: '圖片 Image' },
          ),
        }),
        { label: '流程 Process（建議 3 張）', itemLabel: (p) => p.fields.title.value },
      ),
    },
  });

// Brands: one tile per brand on the Work index (All view), each with its own
// page at /work/brand/<slug>/. Works link to a brand by name: the work's
// 品牌 Brand field, or 客戶 Client when Brand is empty, matched case-insensitively.
const brands = collection({
  label: '品牌 Brands',
  path: 'src/content/brands/*',
  slugField: 'name',
  format: { data: 'json' },
  columns: ['name'],
  schema: {
    name: fields.slug({
      name: { label: '名稱 Name', description: '必須和作品的「品牌 Brand」或「客戶 Client」欄位一致，作品才會歸到這個品牌。' },
      slug: { label: '網址代稱 Slug', description: '品牌頁網址 /work/brand/<slug>/' },
    }),
    logo: fields.image({
      label: 'Logo（建議 SVG，或透明背景 PNG／WebP）',
      directory: 'public/images/brands',
      publicPath: '/images/brands/',
    }),
    description_en: fields.text({ label: '簡介（英文）Short description EN（選填）', multiline: true }),
    description_zh: fields.text({ label: '簡介（中文）Short description ZH（選填）', multiline: true }),
    website: fields.url({ label: '官網 Website（選填）' }),
  },
});

const listSettings = (label: string, file: string, hint: string) =>
  singleton({
    label,
    path: `src/content/settings/${file}`,
    format: { data: 'json' },
    schema: {
      items: fields.array(
        fields.object({
          value: fields.text({
            label: '代碼 Value',
            description: '英文小寫加連字號，例如 outdoor-gear。已被作品使用的代碼改名前，先把作品改掉。',
            validation: { length: { min: 1 }, pattern: { regex: /^[a-z0-9-]+$/, message: '只能用 a-z 0-9 -' } },
          }),
          zh: fields.text({ label: '中文名稱' }),
          en: fields.text({ label: 'English label' }),
        }),
        { label: hint, itemLabel: (p) => `${p.fields.zh.value} / ${p.fields.en.value}` },
      ),
    },
  });

const pairs = (label: string) =>
  fields.array(
    fields.object({ title: fields.text({ label: '標題 Title' }), text: fields.text({ label: '內文 Text' }) }),
    { label, itemLabel: (p) => p.fields.title.value },
  );

const servicesPage = (lang: Lang) =>
  singleton({
    label: L(lang, '服務頁（中文）', 'Services (English)'),
    path: `src/content/pages/${lang}/services`,
    format: { data: 'json' },
    schema: {
      title: fields.text({ label: '總覽標題 Overview title' }),
      intro: fields.text({ label: '總覽一句話 Overview intro' }),
      items: fields.array(
        fields.object({
          slug: fields.text({ label: '網址代號 Slug（不要改）' }),
          name: fields.text({ label: '名稱 Name' }),
          intro: fields.text({ label: '一句話 Intro' }),
          image: fields.object(
            {
              src: fields.text({ label: '圖片路徑 Image path（/images/works/...）' }),
              alt: fields.text({ label: '替代文字 Alt text' }),
              focus: focusField('焦點 Focus'),
              focus_mobile: fields.text({ label: '手機焦點 Mobile focus', description: FOCUS_HINT }),
            },
            { label: '主圖 Hero' },
          ),
          deliver: pairs('交付內容 What we deliver'),
          steps: pairs('工作方式 How we work'),
          related: fields.array(fields.text({ label: '作品代號 Work slug' }), { label: '相關作品 Related projects', itemLabel: (p) => p.value }),
        }),
        { label: '服務 Services', itemLabel: (p) => p.fields.name.value },
      ),
    },
  });

const about = (lang: Lang) =>
  singleton({
    label: L(lang, '關於（中文）', 'About (English)'),
    path: `src/content/pages/${lang}/about`,
    format: { data: 'json' },
    schema: {
      title: fields.text({ label: '標題 Title' }),
      intro: fields.text({ label: '引言 Intro', multiline: true }),
      hero: coverFields('about'),
      paragraphs: fields.array(fields.text({ label: '段落 Paragraph', multiline: true }), {
        label: '段落 Paragraphs',
        itemLabel: (p) => p.value.slice(0, 40),
      }),
      services: fields.array(fields.text({ label: '服務 Service' }), { label: '服務 Services', itemLabel: (p) => p.value }),
      email: fields.text({ label: 'Email' }),
      address: fields.text({ label: '地址 Address', multiline: true }),
    },
  });

export default config({
  // GitHub mode once the GitHub App exists (PUBLIC_KEYSTATIC_GITHUB_APP_SLUG set),
  // or PUBLIC_KEYSTATIC_STORAGE=github for the one-time setup flow; else local files.
  // The admin opens on the repo's default branch (main): saving commits to main,
  // which Workers Builds deploys to oxydesigns.com. branchPrefix hides every other
  // branch (redesign/site etc.) from the branch picker; drafts the owner creates
  // in the admin are named keystatic/<name> and get their own preview build.
  storage:
    import.meta.env.PUBLIC_KEYSTATIC_GITHUB_APP_SLUG || import.meta.env.PUBLIC_KEYSTATIC_STORAGE === 'github'
      ? { kind: 'github', repo: 'samwi-dev/oxy-design-website', branchPrefix: 'keystatic/' }
      : { kind: 'local' },
  ui: {
    brand: { name: 'Oxy design' },
    navigation: {
      'Works 作品': ['worksEn', 'worksZh', 'brands', 'categories', 'services'],
      'Journal 誌': ['journalEn', 'journalZh'],
      'Pages 頁面': ['homeEn', 'homeZh', 'aboutEn', 'aboutZh', 'servicesEn', 'servicesZh'],
    },
  },
  // English is the default language (site root /); Chinese lives at /zh/.
  collections: { worksEn: work('en'), worksZh: work('zh'), brands, journalEn: journal('en'), journalZh: journal('zh') },
  singletons: {
    categories: listSettings('作品分類 Categories', 'categories', '分類（單選；順序即篩選按鈕順序）'),
    services: listSettings('服務標籤 Services', 'services', '服務標籤（可複選；順序即標籤順序）'),
    homeEn: home('en'), homeZh: home('zh'), aboutEn: about('en'), aboutZh: about('zh'), servicesEn: servicesPage('en'), servicesZh: servicesPage('zh') },
});
