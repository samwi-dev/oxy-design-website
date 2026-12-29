import categories from '../content/settings/categories.json';
import services from '../content/settings/services.json';
export type Lang = 'zh' | 'en';
export const LANGS: Lang[] = ['en', 'zh'];
export const DEFAULT_LANG: Lang = 'en'; // English at /, Chinese at /zh/ (no auto-redirect)

export const prefix = (lang: Lang) => (lang === 'zh' ? '/zh' : '');
export const href = (lang: Lang, path: string) => `${prefix(lang)}${path}`;

/** Map the current path to the equivalent page in the other language. */
export function switchPath(pathname: string, to: Lang): string {
  const bare = pathname.replace(/^\/zh(?=\/|$)/, '') || '/';
  return to === 'zh' ? `/zh${bare}` : bare;
}

// Work category (one per work) and service tags (several per work). Single
// sources: src/content/settings/categories.json and services.json, editable in
// Keystatic as「作品分類」and「服務標籤」. Keystatic options, the content
// schema and these labels all read those files.
export const CATEGORIES = categories.items;
export const catLabel = (value: string, lang: Lang) => CATEGORIES.find((c) => c.value === value)?.[lang] ?? value;
export const SERVICES = services.items;
export const serviceLabel = (value: string, lang: Lang) => SERVICES.find((c) => c.value === value)?.[lang] ?? value;

export const INQUIRY_TYPES = [
  { value: 'product', zh: '產品設計', en: 'Product design' },
  { value: 'brand', zh: '品牌', en: 'Brand' },
  { value: 'oem-odm', zh: 'OEM / ODM', en: 'OEM / ODM' },
  { value: 'press', zh: '媒體', en: 'Press' },
  { value: 'other', zh: '其他', en: 'Other' },
] as const;

const dict = {
  work: { zh: '作品', en: 'Work' },
  studio: { zh: '工作室', en: 'Studio' },
  journal: { zh: '誌', en: 'Journal' },
  posts: { zh: '篇', en: 'posts' },
  read: { zh: '閱讀', en: 'Read' },
  inquiry: { zh: '洽詢', en: 'Inquiry' },
  menu: { zh: '選單', en: 'Menu' },
  close: { zh: '關閉', en: 'Close' },
  taipei: { zh: '台北', en: 'Taipei' },
  scroll: { zh: '往下', en: 'Scroll' },
  selectedWork: { zh: '精選作品', en: 'Selected work' },
  viewCase: { zh: '看案例', en: 'View case' },
  allWork: { zh: '全部作品', en: 'All work' },
  startInquiry: { zh: '開始洽詢', en: 'Start an inquiry' },
  inquiryBand: { zh: '有產品想做出來？', en: 'Have something to make?' },
  projects: { zh: '個專案', en: 'projects' },
  all: { zh: '全部', en: 'All' },
  allServices: { zh: '所有服務', en: 'All services' },
  archive: { zh: '更多作品', en: 'Archive' },
  case: { zh: '案例', en: 'Case' },
  client: { zh: '客戶', en: 'Client' },
  year: { zh: '年份', en: 'Year' },
  role: { zh: '角色', en: 'Role' },
  services: { zh: '服務', en: 'Services' },
  deliver: { zh: '交付內容', en: 'What we deliver' },
  howWeWork: { zh: '工作方式', en: 'How we work' },
  related: { zh: '相關作品', en: 'Related projects' },
  otherServices: { zh: '其他服務', en: 'Other services' },
  contents: { zh: '目錄', en: 'Contents' },
  sections: { zh: '段', en: 'sections' },
  previous: { zh: '上一個', en: 'Previous' },
  next: { zh: '下一個', en: 'Next' },
  discover: { zh: '探索', en: 'Discover' },
  social: { zh: '社群', en: 'Social' },
  language: { zh: '語言', en: 'Language' },
  contact: { zh: '聯絡', en: 'Contact' },
  privacy: { zh: '隱私權', en: 'Privacy' },
  consent: { zh: '送出即表示你同意我們使用這些資料回覆你的洽詢。詳見', en: 'By sending, you agree we use these details to reply to your inquiry. See our' },
  privacyNotice: { zh: '隱私權聲明', en: 'Privacy notice' },
  back: { zh: '返回', en: 'Back' },
  name: { zh: '姓名', en: 'Name' },
  email: { zh: '電子郵件', en: 'Email' },
  company: { zh: '公司', en: 'Company' },
  inquiryType: { zh: '需求類型', en: 'Inquiry type' },
  message: { zh: '訊息', en: 'Message' },
  optional: { zh: '選填', en: 'Optional' },
  send: { zh: '送出洽詢', en: 'Send inquiry' },
  quickContact: { zh: 'Google 登入與聊天', en: 'Google sign-in and chat' },
  newTab: { zh: '（另開分頁）', en: ' (opens in a new tab)' },
  sending: { zh: '傳送中', en: 'Sending' },
  sent: { zh: '已送出', en: 'Sent' },
  sentBody: { zh: '謝謝，我們會在兩個工作天內回覆。', en: 'Thank you. We reply within two working days.' },
  errRequired: { zh: '必填', en: 'Required' },
  errEmail: { zh: 'Email 格式不正確', en: 'Check the email address' },
  googleFilled: { zh: '已帶入 Google 帳號的 Email。', en: 'Email filled in from your Google account.' },
  googleManual: { zh: '改用手動輸入', en: 'Type a different email' },
  errGoogle: { zh: '無法驗證 Google 登入。請重新登入，或直接輸入 Email 後送出。', en: 'Google sign-in could not be verified. Sign in again, or type your email and send.' },
  confirm: { zh: '確認', en: 'Confirm' },
  confirmed: { zh: '已確認', en: 'Confirmed' },
  confirmFirst: { zh: '請先按「確認」核對姓名與 Email。', en: 'Press Confirm to check your name and email.' },
  errGeneric: { zh: '送出失敗，請稍後再試或直接寄信給我們。', en: 'Could not send. Try again, or email us directly.' },
  errRateLimited: { zh: '送出次數太頻繁，請稍候一分鐘再試。', en: 'Too many attempts. Please wait a minute and try again.' },
  errTurnstile: { zh: '請完成驗證', en: 'Please complete the check' },
  files: { zh: '附件', en: 'Files' },
  filesDrop: { zh: '拖放檔案到這裡，或貼上（Ctrl／⌘ + V）', en: 'Drop files here, or paste (Ctrl / ⌘ + V)' },
  filesChoose: { zh: '選擇檔案', en: 'Choose files' },
  filesHint: { zh: '最多 5 個檔案，單檔 10 MB，合計 25 MB。圖片（JPG、PNG、WEBP、HEIC）、PDF、AI、EPS、SVG、ZIP、XLSX、DOCX。', en: 'Up to 5 files, 10 MB each, 25 MB total. Images (JPG, PNG, WEBP, HEIC), PDF, AI, EPS, SVG, ZIP, XLSX, DOCX.' },
  fileRemove: { zh: '移除', en: 'Remove' },
  fileAdded: { zh: '已加入', en: 'Added' },
  errFileType: { zh: '不支援這種檔案格式', en: 'This file type is not supported' },
  errFileSize: { zh: '檔案超過 10 MB', en: 'File is larger than 10 MB' },
  errFileTotal: { zh: '附件合計超過 25 MB', en: 'Files add up to more than 25 MB' },
  errFileCount: { zh: '最多 5 個檔案', en: 'Up to 5 files' },
  uploading: { zh: '上傳中', en: 'Uploading' },
  notFound: { zh: '找不到這一頁', en: 'Page not found' },
  notFoundBody: { zh: '這個網址不存在，或已經搬家了。', en: 'This address does not exist, or it has moved.' },
  home: { zh: '首頁', en: 'Home' },
  placeholderNote: { zh: '目前作品與圖片為範例佔位內容。', en: 'Works and images are placeholders for now.' },
} as const;

export type Key = keyof typeof dict;
export const t = (lang: Lang, key: Key) => dict[key][lang];
