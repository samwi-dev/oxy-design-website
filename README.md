# Oxy design 網站

氧氣設計有限公司（Oxy Design LTD）官網。Astro 靜態網站，部署成 **Cloudflare Worker＋靜態資源**（Workers Builds，專案名 `oxy-design-website`）；洽詢表單由同一個 Worker 處理，存進 D1。

- **英文是預設語言**：英文版在 `/`，中文版在 `/zh/`，不自動轉址。英文頁面不出現任何中文，只有右上角語言切換的「中文」兩個字例外。
- 語言切換在頁首右上角（桌機、手機都有），`EN / 中文` 切到同一頁的另一語言版本。
- 內容（作品、首頁、關於）用 **Keystatic** 編輯，存成 repo 裡的 Markdown / JSON。
- 設計規格：`styleboard/index.html`（風格板）、`styleboard/wireframes.html`（線框）。
- 舊版單頁網站保留在 `legacy/`（目前 `main` 的 GitHub Pages 仍在用，見文末「舊站」）。
- 部署流程：push 任何分支 → Cloudflare 自動產生該分支的 Worker 預覽網址；合併進 `main` → 正式站。

## 目錄

```
src/
  styles/tokens.css        設計 token 唯一正本（字體、顏色、字級、間距、圖框）
  styles/site.css          元件樣式（只引用 token）
  content/works/zh|en/     作品，一個作品一個 .md，中英文同檔名（slug）
  content/journal/zh|en/   誌（Journal）文章，一篇一個 .md，中英文同檔名
  content/pages/zh|en/     首頁 home.json、關於 about.json
  content/settings/categories.json  作品分類清單（單選，唯一正本）
  content/settings/services.json    服務標籤清單（複選，唯一正本）
  components/              FrameFull（滿版）、FrameInline（說明圖）、LongForm（紙張長文＋圖框，案例與誌共用）、Nav、Footer、InquiryForm、InquiryModal
  views/                   各頁版面（Home、WorkIndex、Case、JournalIndex、Post、About、Inquiry、NotFound）
  pages/  pages/zh/        路由（英文在 pages/，中文在 pages/zh/；很薄，只呼叫 views）
  lib/i18n.ts              介面文字中英對照、分類、洽詢類型
  lib/site.ts              網域、Email、社群連結
  scripts/site.ts          前端行為（時鐘、選單、洽詢視窗與表單、作品篩選）；每次換頁重新初始化，並只在需要的頁面載入 motion／model-viewer
  scripts/motion.ts        GSAP（ScrollTrigger、SplitText）＋ Lenis 平滑捲動
public/models/works/       作品 3D 模型 .glb（Keystatic 上傳時自動建立）
public/images/             圖片（Keystatic 上傳時自動建立 works/、journal/、home/、about/；目前沒有任何圖）
worker/index.ts            Worker 入口：/api/inquiry（驗證 → Turnstile → 寫入 D1 → 選擇性寄信）、Keystatic 後台路由，其餘交給靜態資源
worker/rate-limit.ts       /api/inquiry 限流：每個 IPv4 或 IPv6 /64 每 60 秒 5 次。Rate Limiting binding 只是概略的第一道，精確計數在 Durable Object（不存 IP，逾 60 秒即刪）。測試：npm run test:rate-limit
worker/retention.ts        每日排程：刪除 365 天前的洽詢與附件（見「洽詢資料保存期限」）
worker/wrangler.build.jsonc  建置用設定（Astro Cloudflare adapter 讀；只有名稱、入口、日期）
wrangler.jsonc             部署設定（main = dist/server/entry.mjs、靜態資源 dist/client、404、D1 binding、預覽、build 指令）
migrations/                D1 資料表
public/robots.txt          指向 sitemap-index.xml（建置時由 @astrojs/sitemap 產生，英文為預設語系）
keystatic.config.ts        後台欄位定義
scripts/                   screenshots.mjs（截圖＋表單端到端測試）、privacy-shots.mjs（隱私頁截圖＋CSP／溢出／cookie 檢查）、retention-test.mjs
```

## 本機開發

需求：Node 22.23.4 以上（`.node-version` 固定 24.16.0，Workers Builds 也讀這個檔）。

```bash
npm install
npm run dev            # http://127.0.0.1:4321 ，後台 http://127.0.0.1:4321/keystatic
```

測試洽詢表單（含 API 與本機 D1）：

```bash
cp .dev.vars.example .dev.vars          # Turnstile 測試金鑰，一定通過
npm run db:migrate:local                # 建立本機 D1 資料表（只需一次）
npm run preview                         # wrangler dev：先 npm run build，再跑 Worker，http://127.0.0.1:8788
# 查看收到的洽詢
npx wrangler d1 execute inquiries --local --command "SELECT * FROM inquiries ORDER BY id DESC"
```

## 洽詢資料保存期限

隱私權聲明（`/privacy`、`/zh/privacy`）承諾：洽詢資料與附件保存 1 年後自動刪除。兩層機制：

1. **Worker 排程**（`wrangler.jsonc` 的 `triggers.crons`，每天 03:17 UTC）：`worker/retention.ts` 刪除 `created_at` 早於 365 天的 `inquiries`、對應 `inquiry_files` 與 R2 物件。每次最多 20 批 × 50 筆，先刪 R2 再刪 D1（R2 失敗時資料列留著隔天重試），每個 DELETE 都再檢查一次 `created_at`，不會動到 365 天內的資料。結果寫進 Worker log：`{"job":"retention","cutoff":…,"inquiries":n,"files":n,"objects":n,"more":false}`。預覽版本不跑 cron。
2. **R2 生命週期規則**（備援，wrangler.jsonc 無法設定，需在 Cloudflare 設一次）：bucket `oxy-inquiry-uploads`，前綴 `inquiries/`，上傳 365 天後刪除。
   ```bash
   npx wrangler r2 bucket lifecycle add oxy-inquiry-uploads inquiries-365d inquiries/ --expire-days 365
   npx wrangler r2 bucket lifecycle list oxy-inquiry-uploads
   ```

測試：`npm run test:retention`（記憶體 SQLite＋真實 migrations）。本機實跑：`npx wrangler dev --test-scheduled` 後 `curl "http://127.0.0.1:8788/cdn-cgi/handler/scheduled"`。

Google Workspace 信箱裡的通知信不在上述範圍，如需同步刪除請在 Workspace 設保留規則。

`wrangler dev` 在本機不需要登入 Cloudflare。`npm run deploy:dry` 會完整建置並打包但不上傳，可用來檢查設定。

## 日常維護

### 換照片

目前網站**沒有任何圖片**（佔位圖已全部移除）。圖框版位都還在：沒有圖時，首頁主視覺和案例頁封面會顯示一塊素色深底，其他滿版位置收成一行標題，說明圖則直接不顯示。上傳圖片後就會自動出現。

1. `npm run dev`，打開 `/keystatic`。
2. 進到要改的作品（或「首頁」「關於」），在圖片欄位上傳新圖，按 Save。
3. 設定**焦點 Focus**：主體在圖中的位置，格式 `x% y%`（`0% 0%` 左上、`50% 50%` 正中）。滿版圖在不同螢幕比例會裁切，焦點決定裁切時保住哪一塊。手機版可另設 `focus_mobile`，或另上傳直式圖 `src_mobile`。
4. 規則：作品展示圖一律滿版（`full`），說明用圖用 `inline-m`（680 寬 3:2）或 `inline-s`（4:3，連續兩張自動並排），圖表／UI 截圖選 `contain` 不裁切。**不要改 CSS 來調圖**。

建議尺寸：滿版橫圖 3200×2000（16:10），手機直式 1290×2580，說明圖 2000 寬內。JPG 品質 75 左右即可。

不用後台也可以：把圖放進 `public/images/works/<slug>/`，再改該作品 `.md` 開頭的路徑。

### 作品 3D 模型（CLO 3D）

1. CLO 3D 匯出 **GLB**（File → Export → glTF，選 binary `.glb`）。檔案盡量壓在 10 MB 內（減面、貼圖 2K 以下）。
2. `/keystatic` → 作品 → 「3D 模型 3D model」上傳 `.glb`，Save。中英兩個版本各自設定。
3. 案例頁的資訊列下方會出現可拖曳旋轉的 3D 檢視（`<model-viewer>`，Apache 2.0）。沒設就不顯示，也不會載入任何 3D 程式。

### 動態（Motion）

三層，都尊重系統的「減少動態」設定（`prefers-reduced-motion: reduce`：關閉平滑捲動與所有位移，只留淡入）。

1. **零 JS**：換頁用 Astro `<ClientRouter />`（View Transitions，淡入淡出）；捲動淡入用 CSS scroll-driven animations（`animation-timeline: view()`，包在 `@supports` 內，不支援的瀏覽器直接顯示）。規則在 `site.css` 的 Motion 區。滿版作品圖只有淡入加輕微縮放，沒有視差。
2. **GSAP 3 ＋ Lenis**（`src/scripts/motion.ts`）：標題逐字浮現（SplitText，加 `data-split`）、首頁流程區釘住並依序點亮 01→03（ScrollTrigger pin，只在桌機，加 `data-pin`）、首頁精選編號跟著捲動到的作品亮起（`data-index`／`data-panel`）。Lenis 驅動捲動，GSAP ticker 同步。頁面有這些屬性才會載入這包程式。
3. **`<model-viewer>`**：只在有 3D 模型的作品頁動態載入。

換頁時（ClientRouter）`astro:before-swap` 會清掉所有 ScrollTrigger、SplitText 和 Lenis，`astro:page-load` 再重建，不會重複綁定。新增會動的元件時，初始化寫在 `site.ts` 的 `astro:page-load` 裡，不要寫在 `.astro` 的 `<script>` 頂層（換頁後不會再跑）。之後的影片、Lottie、Rive 另議；不用 Spline。

### 改字體

字體：**IBM Plex Sans**（標題、內文、導覽、表單、按鈕）與 **IBM Plex Mono**（`[ 01 ]` 標籤、編號、台北時間、圖說、分類／服務標籤、頁尾），兩者都是 OFL 授權。由 Astro 內建的 fonts API 在建置時從 Google Fonts 下載，打包到 `/_astro/fonts/` 自架，網站執行時不會連到 Google。

- 字體家族與要載入的字重（目前 400、500）：`astro.config.mjs` 的 `fonts`。
- 用在哪裡、字重、字級、行高：只改 `src/styles/tokens.css`（`--font-*`、`--weight-*`、`--text-*`、`--leading-*`）。目前設定：導覽 500 14px；H1 500，40→96px，字距 -0.02em；Mono 標籤 400 12px 大寫、字距 0.08em；內文 400 16→17px，行高 1.6；表單輸入至少 16px。
- 中文：目前**不載入中文網路字型**，`/zh/` 用系統字（`tokens.css` 的 `"Oxy CJK"` 依序找 PingFang TC、Noto Sans TC、Microsoft JhengHei）。之後要改用 IBM Plex Sans TC：`npm i @ibm/plex-sans-tc@1.1.1`，把它的 woff2 自架，再把 `--font-cjk` 指向它。

### 改文字

- 作品內文、首頁、關於：Keystatic 後台，或直接改 `src/content/` 裡的檔案。
- 導覽列、按鈕、表單標籤等介面文字：`src/lib/i18n.ts`（每一條都有 zh／en）。
- Email、社群連結：`src/lib/site.ts`（`social` 填了才會在頁尾顯示「社群」欄）。

### 新增作品

1. `/keystatic` → 「Works (English)」→ Create，填完按 Save（英文是預設語言，先建英文）。
2. 「作品（中文）」建立同一個作品，**slug 必須和英文版相同**，語言切換才會對到同一頁。
3. 勾「精選 Featured」會出現在首頁精選與作品頁的滿版區；沒勾的放在下方列表。
4. 內文用 H2 小標分段；圖庫每張圖的「放在第幾段之後」決定圖插在哪裡（0 = 內文前）。

### 寫一篇誌（Journal）

1. `/keystatic` → 「Journal (English)」→ Create：標題、摘要、日期、封面（滿版，可空）、內文。
2. 「誌（中文）」建立同一篇，slug 與英文版相同。
3. 圖片規則同作品：圖庫的 `full` 滿版穿插在段落之間，`inline-m`／`inline-s` 放在紙張欄內。
4. 最新一篇會以滿版封面出現在 `/journal/` 最上方，其餘依日期排列。

### 改作品分類／服務標籤

每個作品有一個**分類**（單選）和多個**服務標籤**（複選），清單各只有一個正本：

- 分類：`src/content/settings/categories.json`（後台「作品分類 Categories」），目前是包袋、服裝、戶外裝備、配件。
- 服務標籤：`src/content/settings/services.json`（後台「服務標籤 Services」），目前是產品設計、3D 打樣（CLO 3D）、品牌、OEM-ODM。

每筆有 `value`（篩選用代碼，英文小寫）、中文、英文名稱；清單順序就是作品頁篩選按鈕和標籤的順序。作品頁可以依分類和服務標籤篩選，標籤也會顯示在作品卡片和案例頁。

1. 在後台改好清單並 Save（或直接改該 JSON）。
2. 重新啟動 `npm run dev`，作品編輯頁的選項才會更新。
3. 若刪除或改名了某個 `value`，用到它的作品要一併改掉，否則 `npm run build` 會報錯（防止作品掉進不存在的分類）。

### 新增功能／頁面

1. 新增版面：`src/views/新頁.astro`（接收 `lang`）。
2. 路由：`src/pages/新頁/index.astro`（英文）和 `src/pages/zh/新頁/index.astro`（中文），各一行呼叫 view。
3. 介面文字加進 `src/lib/i18n.ts`；導覽連結加在 `src/components/Nav.astro` 和 `Footer.astro`。
4. 樣式加在 `src/styles/site.css`，只用 tokens 的變數。
5. 需要後端：在 `worker/index.ts` 的 `fetch` 加一條 `/api/...` 路由（只有 `/api/*` 會先進 Worker，見 `wrangler.jsonc` 的 `run_worker_first`），資料表變更新增 `migrations/000N_*.sql`。
6. `npm run build` 通過、`npm run preview` 實測後再提交。

## 部署（Cloudflare Workers Builds）

Cloudflare 專案已建立：Worker `oxy-design-website`，連結 GitHub repo，production branch `main`，deploy command `npx wrangler deploy`，dashboard 的 build command 留空。`npx wrangler deploy` 會先執行 `wrangler.jsonc` 裡的 `build.command`（`npm run build`），再上傳 Worker 和 `dist/`。

**流程**

- push 任何分支、或開 PR → Workers Builds 執行 `npx wrangler preview`（先跑 `npm run build`），產生該分支的**預覽網址**（PR 上會出現連結），洽詢寫進 `inquiries-preview`。
- 合併進 `main` → 自動部署到正式站。

**第一次上線前（網站負責人做）**

1. 資料表：`npx wrangler login` 後
   - 正式：`npx wrangler d1 migrations apply inquiries --remote`
   - 預覽：`npx wrangler d1 execute inquiries-preview --remote --file migrations/0001_inquiries.sql`；`0002_inquiry_files.sql` 同樣跑一次（`migrations apply` 只認最上層的 `d1_databases`，預覽庫寫在 `previews` 區塊，所以用 execute；之後每個新 migration 檔也要這樣各跑一次）

   D1 binding 都寫在 `wrangler.jsonc`：正式站 `DB` → `inquiries`；分支預覽（`npx wrangler preview`）的 `DB` → `inquiries-preview`，測試資料不會進正式庫。
2. Turnstile：Cloudflare 後台 → Turnstile 新增網站（網域 `oxydesigns.com` 及 Worker 的 `*.workers.dev` 預覽網域），拿到兩把金鑰：
   - **Site key** → Worker → Settings → Build → **Build variables** 新增 `PUBLIC_TURNSTILE_SITE_KEY`，只設在正式（`main`）的觸發條件上（建置時寫進 HTML）。
   - **Secret key** → Worker → Settings → Variables and Secrets 新增**正式**的 **Secret** `TURNSTILE_SECRET_KEY`（或 `npx wrangler secret put TURNSTILE_SECRET_KEY`）。
   - **預覽不用設**：沒有 `PUBLIC_TURNSTILE_SITE_KEY` 時，`src/lib/site.ts` 自動用 Cloudflare 一定通過的測試 site key；`wrangler.jsonc` 的 `previews.vars` 放公開的測試 secret `1x0000000000000000000000000000000AA`。所以預覽網址的表單可以完整送出，寫進 `inquiries-preview`。（測試金鑰是公開文件裡的，不是機密；正式 secret 絕不寫進 repo。）
3. Email 通知（選用）：Resend 申請 API key、驗證寄件網域後，新增 **Secret** `RESEND_API_KEY`，以及一般變數 `NOTIFY_TO`（多個用逗號）、`NOTIFY_FROM`。沒設就只存 D1、不寄信。`wrangler.jsonc` 有 `keep_vars: true`，後台設的變數不會被部署覆蓋。
   **附件**：表單可附最多 5 個檔（單檔 10 MB、合計 25 MB；圖片、PDF、AI/EPS/SVG、ZIP、XLSX、DOCX，清單在 `src/lib/uploads.ts`），可拖放、選檔或 Ctrl/⌘+V 貼上。檔案存在私有 R2 bucket（正式 `oxy-inquiry-uploads`、預覽 `oxy-inquiry-uploads-preview`，binding `UPLOADS`，key `inquiries/<洽詢 id>/<序號>-<檔名>`），D1 `inquiry_files` 記錄，並作為附件寄給 `NOTIFY_TO`。下載：`npx wrangler r2 object get oxy-inquiry-uploads/<key> --remote --file <本機檔名>`。端對端測試：`node scripts/inquiry-upload-test.mjs <網址>`（需測試金鑰的 Turnstile）。
   **Google 一鍵登入（選用）**：洽詢表單可用 Google 帳號帶入 Email；不登入照樣可手動填寫。只需要公開的 OAuth **Client ID**（不需要 client secret）：貼進 `src/lib/site.ts` 的 `GOOGLE_CLIENT_ID`（或建置變數 `PUBLIC_GOOGLE_CLIENT_ID`），空白＝功能關閉、不載入任何 Google 程式。Google Cloud 端的「Authorized JavaScript origins」要加 `https://oxydesigns.com`、要測試的預覽網址，本機則加 `http://localhost` 與 `http://localhost:8788`。Worker 端驗證在 `worker/google.ts`（`npm run test:google`）。
4. 建置用 Node 版本由 repo 的 `.node-version` 決定（Astro 7 需要 22.23.4 以上），不用另設。
5. 自訂網域：Worker → Settings → Domains & Routes → 加 `oxydesigns.com`。

## 回滾

- **最快**：Cloudflare 後台 → Worker `oxy-design-website` → Deployments → 選上一個正常版本 → **Rollback**；或 `npx wrangler rollback`。幾秒生效，不動 git。
- **程式碼層**：`git revert <壞掉的 commit>` 後 push 到 `main`，會觸發新部署。不要用 `git push --force` 改寫 main。
- **資料表**：D1 migration 不會自動回滾。改資料表前先 `npx wrangler d1 export inquiries --remote --output backup.sql` 備份；D1 也有 Time Travel：`npx wrangler d1 time-travel restore inquiries --timestamp <時間>`。

## Keystatic：GitHub 模式（線上後台）

GitHub App 已建立（slug `samwi-dev-keystatic`）。運作方式：

- 所有頁面照舊建置成靜態檔；只有 `/keystatic` 和 `/api/keystatic/*` 由 Worker 即時執行（Astro Cloudflare adapter）。`/api/inquiry` 仍在 `worker/index.ts`。
- **模式切換**看 `PUBLIC_KEYSTATIC_GITHUB_APP_SLUG`：建置時（正式與所有預覽）`astro.config.mjs` 預設為 `samwi-dev-keystatic`（公開值，不是機密），所以線上一律 GitHub 模式；本機 `npm run dev` 沒有 `.env` 時是 local 模式（直接改檔），`.env` 有設才切到 GitHub。
- 建置流程：`npm run build` 由 adapter 把 `worker/index.ts` 打包成 `dist/server/entry.mjs`、頁面放 `dist/client/`。adapter 讀 `worker/wrangler.build.jsonc`（只有名稱、入口、日期）；部署讀 `wrangler.jsonc`（binding、預覽、assets 規則，`main` 指向打包好的 `entry.mjs`）。兩個檔的 `name`、`compatibility_date` 要一致。

### 網站負責人要做的事

1. **用 Keystatic 的設定流程建立 GitHub App**（本機做一次）：
   1. 專案根目錄建 `.env`（已在 .gitignore），內容一行：`PUBLIC_KEYSTATIC_STORAGE=github`。
   2. `npm run dev`，打開 http://127.0.0.1:4321/keystatic → 按 **Log in with GitHub**，會轉到 `/keystatic/setup`（Keystatic Setup 畫面）。
      - **Deployed App URL**：填 `https://redesign-site-oxy-design-website.samwi.workers.dev`（現在的預覽；上線後再到 GitHub 加 oxydesigns.com，見第 2 步）。
      - **GitHub organization**：留空（建在個人帳號 samwi-dev 底下）。
      - 按 **Create GitHub App** → GitHub 頁面確認名稱（例如 `oxy-design-keystatic`）→ Create。
   3. 完成後 Keystatic 會把 `KEYSTATIC_GITHUB_CLIENT_ID`、`KEYSTATIC_GITHUB_CLIENT_SECRET`、`KEYSTATIC_SECRET`、`PUBLIC_KEYSTATIC_GITHUB_APP_SLUG` 寫進 `.env`。**這個檔不要 commit。**
   4. 依畫面把 App **安裝到 `samwi-dev/oxy-design-website`**（Only select repositories → 選這個 repo）。
2. **加 callback URL**：GitHub → Settings → Developer settings → GitHub Apps → 這個 App → **Callback URL** 加入（GitHub 不支援萬用字元，要一條一條加）：
   - `https://redesign-site-oxy-design-website.samwi.workers.dev/api/keystatic/github/oauth/callback`（`redesign/site` 分支的固定預覽網址；每次 commit 的 `<hash>-oxy-design-website…` 網址會變，登入請用這個）
   - `https://oxydesigns.com/api/keystatic/github/oauth/callback`（正式站；`www.oxydesigns.com` 由 Worker 301 轉到 `oxydesigns.com`，不必另加 www）
   - `http://127.0.0.1:4321/api/keystatic/github/oauth/callback`（本機用；設定流程通常已自動加，沒有就補上）
3. **Cloudflare 設定**（值都從 `.env` 複製）：

   | 哪裡 | 名稱 | 正式（main） | 預覽 |
   |---|---|---|---|
   | （不用設） | `PUBLIC_KEYSTATIC_GITHUB_APP_SLUG` | 已寫在 `astro.config.mjs` | 同左 |
   | Variables and Secrets → **Secret** | `KEYSTATIC_GITHUB_CLIENT_ID` | 設 | `npx wrangler preview secret put KEYSTATIC_GITHUB_CLIENT_ID` |
   | 同上 | `KEYSTATIC_GITHUB_CLIENT_SECRET` | 設 | `npx wrangler preview secret put KEYSTATIC_GITHUB_CLIENT_SECRET` |
   | 同上 | `KEYSTATIC_SECRET` | 設 | `npx wrangler preview secret put KEYSTATIC_SECRET` |

   正式的 Secret 也可以用 `npx wrangler secret put <名稱>`。設好後重新部署（push 一個 commit，或後台 Retry build）。
4. 打開 `https://<網址>/keystatic` → Log in with GitHub。

### 存檔會 commit 到哪個分支

- 後台一律開在 repo 的預設分支 `main`，不用選分支：存檔就 commit 到 `main` → 自動部署正式站（每按一次 Save 就是一次部署，通常 1–2 分鐘生效）。正式站 https://oxydesigns.com/keystatic 和預覽網址的後台都一樣，存檔位置跟後台開在哪個網址無關。
- `keystatic.config.ts` 設了 `branchPrefix: 'keystatic/'`：分支選單只列 `main` 和 `keystatic/` 開頭的分支（`redesign/site` 等開發分支不會出現）。想先存草稿：在後台開新分支（自動命名 `keystatic/<名稱>`），Workers Builds 會為它建預覽，確認後在 GitHub 開 PR 合併到 `main`。
- 圖片、3D 模型也一起 commit 進 repo（`public/images/`、`public/models/`），單檔請控制在 25 MB 內。

### 本機想回到 local 模式

把 `.env` 裡的 `PUBLIC_KEYSTATIC_GITHUB_APP_SLUG` 和 `PUBLIC_KEYSTATIC_STORAGE` 兩行刪掉或加 `#`，重開 `npm run dev`，後台就改回直接改本機檔案。

## 舊站

`legacy/` 是舊版單頁網站（`main` 分支根目錄的 `index.html` 由 GitHub Pages 提供）。本分支合併進 `main` 後根目錄不再有 `index.html`，GitHub Pages 舊網址會失效；請先完成 Cloudflare Worker 部署與網域切換，再決定是否關閉 GitHub Pages。`legacy/build.py` 的路徑仍指向舊結構，僅供存檔。
