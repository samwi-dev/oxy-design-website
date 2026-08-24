# Oxy Design — Company Portfolio

氧氣設計有限公司（Oxy Design LTD）公司作品集單頁。

線上版：<https://samwi-dev.github.io/oxy-design-portfolio/>

## 檔案結構

- `src/template.html` 是**正本**，所有改動改這支。
- 根目錄 `index.html` 是**建置產物**（base64 圖片已注入），直接改會被下次建置覆蓋。
- 建置指令：`python3 src/build.py`（Windows：`py src\build.py`）

## 內容說明

圖片全部是 Oxy Collection 真實產品攝影（Code Blade／T1 Backpack／T1 Code Air／T1 Tote），**無 AI 生成圖**。字體為 Geist + Geist Mono，走 Google Fonts。全檔內聯無外部相依（Google Fonts 除外），雙擊即可開啟。

`src/to-webp-b64.sh` 只在需要把新的 jpg 轉成 webp 時才用得到，需安裝 `cwebp`；Windows 端需以 Git Bash 或 WSL 執行。日常改文字、改版面不會用到它。
