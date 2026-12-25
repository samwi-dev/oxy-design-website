# 圖片與影片規格 Media specs

站上所有作品（Work）、誌（Journal）與頁面圖片都照這份規格。圖片的多尺寸版本由建置自動產生，上傳時只要放一張夠大的原圖（master）。

## 怎麼運作

1. **Master**：Keystatic 上傳（或手動放）到 `public/images/<works|journal|…>/…` 的檔案。路徑就是內容檔裡寫的 `src`，不用改。
2. **建置**：`npm run build`／`npm run dev` 會先跑 `scripts/images.mjs`（也可單獨 `npm run images`）：
   - 每張 master 產生 WebP（q78）寬度 600／640／1024／1200／1600／2560，**只產生不超過原圖寬度的尺寸**，最大一張＝原圖寬（上限 2560）。永不放大。
   - 輸出到 `public/_img/`，清單寫到 `src/generated/images.json`（兩者都 gitignore，每次建置重建，已存在且比 master 新的檔會跳過）。
   - 作品／誌的封面另外產生 og:image：1200×630 JPG（依封面 focus 裁切）。
3. **元件**：`FrameFull`（滿版）、`FrameInline`（說明圖）、首頁 case strip 讀清單輸出 `srcset`、`sizes`、`width`／`height`；`Base` 的 og:image 改用 1200×630 JPG。清單沒有的圖（例如 `npm run dev` 執行中才上傳的圖）直接用原檔，重開 dev 就會補上。
4. 除了首頁 hero（`eager`）外一律 `loading="lazy"`，並帶 `width`／`height`。

## 圖片規格

| 用途 | Master 寬 | 送出的寬度（srcset） | 檔案上限 |
|---|---|---|---|
| 滿版展示 full（`slot: full`、封面 cover、首頁／作品頁 panel） | 2560 | 640／1024／1600／2560 | 1600 ≤ 250 KB、2560 ≤ 400 KB |
| 說明圖 inline-m／inline-s | 1200 | 600／1200 | 1200 ≤ 120 KB |
| 封面／作品列表縮圖 | （同滿版 master） | 1024／1200 | ≤ 150 KB |
| og:image | 自動 | 1200×630 JPG | ≤ 200 KB |

- 格式：WebP q75–80（建置用 q78）。
- `sizes`：滿版＝ `(min-aspect-ratio: W/H) 100vw, calc(100vh * W / H)`（frame 是 100vw × 100svh 的 `object-fit: cover`，圖比視窗瘦時以高度為準）；inline-m ＝ `(max-width: 760px) 100vw, 680px`；inline-s ＝ `(max-width: 800px) 100vw, 332px`。
- 預算：首屏（above the fold）≤ 500 KB；整頁圖片 ≤ 3 MB；首屏以外 lazy-load。
- **不放大**：來源圖比目標小就用原尺寸，並在 PR 列出。從 Shopify 取圖時抓原檔（網址去掉 `_1370x` 等尺寸後綴或 `?width=`，CDN 回傳上傳時的原尺寸）。
- 手機直式圖 `src_mobile`（≤ 800px 視窗用）同滿版規則。
- 案例頁 hero 用作品的 `hero` 欄位（選填，同滿版規則）；留空維持素色框，保留給動畫。
- 裁切（例如滿版 16:7、直式 1:1.14）請在 master 就裁好；建置只縮放不裁切（og:image 除外）。

## 影片規格

- **圖庫影片**（案例頁滿版版位）：`slot: full` 加 `video: /media/<slug>/<名稱>-v1`，`src` 放 WebP 封面（poster）。原比例完整顯示、不裁切。
- **比例**：依封面尺寸顯示，封面要和影片同比例（建議用影片首幀）；16:9 來源用 1366×768／1280×720。
- **檔案**：`<名稱>-v1-768.{mp4,webm}`（桌機，≤ 5 MB）、`<名稱>-v1-720.{mp4,webm}`（≤ 800px 視窗，≤ 2 MB）。H.264／VP9、無音軌、不放大來源。
- **存放**：私有 R2 bucket `oxy-media`（正式與預覽共用），由 Worker 的 `/media/*` 提供（只接受 GET／HEAD，支援 Range）。快取一年，換影片要換檔名（`-v2`）。
- **上傳**：
  ```bash
  ffmpeg -i in.mp4 -an -vf scale=1344:768,format=yuv420p -c:v libx264 -preset slow -crf 23 -movflags +faststart name-v1-768.mp4
  ffmpeg -i in.mp4 -an -vf scale=1344:768,format=yuv420p -c:v libvpx-vp9 -crf 33 -b:v 0 name-v1-768.webm
  npx wrangler r2 object put oxy-media/<slug>/name-v1-768.mp4 --file name-v1-768.mp4 --content-type video/mp4 --remote
  ```
  手機版把 `scale` 改成 `1260:720`。本機 `npm run preview` 測試時，把 `--remote` 換成 `--local`。
- 行為：`autoplay muted loop playsinline preload="metadata"`，接近視窗才載入；系統設「減少動態」時不自動播放，改顯示控制列。
- **案例頁 hero 影片**：`hero.video`，檔案 `<名稱>-v1-desktop.{mp4,webm}`（≤ 5 MB）與 `-mobile`（≤ 2 MB，≤ 800px 或直立視窗用）。`hero.src`／`src_mobile` 放影片首幀（載入中、減少動態、自動播放被擋時顯示）。產品要完整入鏡時，不要靠 cover 裁切：把 16:9 畫面整格放進較高的畫布（桌機 1920×1200、手機 1080×2400），上下延伸背景。頁面一開就載入並自動播放。超過 30 秒改用 Cloudflare Stream。
- **首頁清單卡片影片**：`Home.astro` 的 `STRIP_VIDEO`，檔案 `<名稱>-v1-768`（1344×768）與 `-720`（≤ 800px 用；900×1600 直式畫布，上下延伸背景，展開時不裁到產品）。收合狀態就播放、展開不重播；減少動態時只顯示 poster。
- 畫面內不放銷售字眼（價格、促銷、購買按鈕等）。
- **首頁第 2 段捲動影像**（`ScrubStage.astro`）：不用 `<video>`（逐格尋幀會卡），改 canvas 播 181 張 WebP（原片每 2 格取 1）。裁中央 8:9，背景用 curves 拉成純白（頁面色由 canvas 畫入）。打包成 `<名稱>-desktop.bin`（1200×1350，≤ 6 MB）與 `-mobile.bin`（720×810，≤ 2.5 MB）：uint32 header 長度 + JSON `{w,h,sizes}` + 串接 WebP。首／末幀 poster 放 `public/images/home/`。
