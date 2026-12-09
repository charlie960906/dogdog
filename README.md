# 浪浪回家 Stray Home × 流浪狗辨識通報平台

React 網站，整合兩個部分：

- **浪浪回家**：民眾通報發現、走失協尋（Google Sheets）、全國公立收容所與政府待認養資料、統計圖表、協尋海報等。
- **流浪狗熱點分析**（`/hotspot` 頁）：YOLO 鏡頭判斷「是不是小狗」→ 上傳 **Firebase Firestore** → 網站即時讀取，
  再結合民眾在本站上傳的「通報發現／走失協尋」裡的狗 → 計算熱區 → Mapbox 地圖顯示熱點。

```
[YOLO 鏡頭 / 模擬鏡頭] --上傳--> [Firebase: sightings] --即時讀取--┐
                                                                   ├─> [網站 /hotspot：熱區排行 + Mapbox 地圖]
[民眾通報／走失協尋表單] --> [Google Sheets] --------讀取-----------┘
```

👉 **第一次使用請看 [Firebase設定.md](Firebase設定.md)**，照步驟做一次就好。
👉 **上台演示請看 [test.md](test.md)**：電腦鏡頭 = CAM-03 運動場。

## 資料夾

| 路徑 | 說明 |
|---|---|
| `detector/detect_dogs.py` | 真的 YOLO 鏡頭：用電腦攝影機、影片或圖片辨識小狗並上傳 |
| `detector/simulate_cameras.py` | 模擬鏡頭：產生中興大學附近 8 支假鏡頭的資料並上傳（示範用） |
| `detector/firebase_store.py` | 上傳到 Firestore 的共用程式 |
| `src/` | React 網站原始碼（Vite + React + Tailwind／daisyUI） |
| `src/pages/` | 各頁面，`Hotspot.jsx` 是流浪狗熱點分析頁 |
| `src/lib/hotspotConfig.js` | 熱點分析設定：Firebase、監測點位置、民眾通報權重 |
| `src/lib/hotspot.js` | 熱點分析演算法（在瀏覽器裡計算） |
| `src/lib/config.js` | Google Sheets、Mapbox 等浪浪回家設定 |
| `src/styles/app.css` | 網站配色主題與樣式（沿用原本的設計） |
| `public/` | 不經打包的檔案：圖示、PWA（`sw.js`、`manifest.webmanifest`）、Cloudflare 用的 `_redirects` |
| `firestore.rules` | Firestore 安全規則：網站只能讀、不能寫 |
| `firebase.json` | Firebase Hosting 設定（把網站放上網路用） |
| `_legacy/` | 舊版多頁 HTML 網站（不會部署）。也有 `hotspot.html` 熱點分析頁，功能和 React 版相同；`web/`、`server/` 是更早的熱點網頁與本地伺服器 |
| `scripts/build-legacy-css.mjs` | 把舊版網站用到的 Tailwind + daisyUI 預先編譯成 `_legacy/css/tailwind.css`（`npm run build:legacy-css`；改了舊版的 class 要重跑） |

## 設定好 Firebase 之後的日常使用

```powershell
python detector/simulate_cameras.py --reset --live
```
第一次要先安裝網站套件（需要 Node.js 20 以上）：

```powershell
npm install
```
```powershell
npm run dev
```

打開 <http://localhost:5173/hotspot>。要產生正式版檔案用 `npm run build`（輸出到 `dist/`）。

舊版網站不用建置，用小伺服器開就好：`python -m http.server 5510 -d _legacy`，打開 <http://localhost:5510/hotspot.html>。

## 部署到 Cloudflare Pages（網站上線）

網站是 Vite 建置的 React 單頁應用，Cloudflare 會在每次 push 後自動執行 `npm run build`，把 `dist/` 放上網。
`public/_redirects` 讓 `/hotspot`、`/adopt` 這類網址重新整理時也能正確開啟。

1. 登入 <https://dash.cloudflare.com/> → 左邊「**Workers 和 Pages**」→「**建立**」→ 選「**Pages**」分頁 →「**連線到 Git**」。
2. 授權 GitHub，選這個專案的 repository →「開始設定」。
3. 建置設定：
   | 欄位 | 填什麼 |
   |---|---|
   | 生產分支 | `main` |
   | 架構預設 | `React (Vite)` |
   | 建置命令 | `npm run build` |
   | 建置輸出目錄 | `dist` |
   | 環境變數（選填） | `NODE_VERSION` = `22` |
   > 已經用舊設定（輸出目錄 `web`）建好專案的話：到 Pages 專案 →「設定」→「建置」把上面三欄改掉，再重新部署。
4. 按「**儲存並部署**」，完成後會拿到網址，例如 `https://stray-dog-map.pages.dev`。
5. 之後只要 `git push` 到 GitHub，Cloudflare 會自動重新部署。

> 有替 Mapbox 金鑰設 URL 限制的話，記得把 `*.pages.dev` 網址加進去。
> 鏡頭程式（YOLO / 模擬）還是在自己電腦上跑，它們上傳到 Firebase，線上網站就會即時看到。

## YOLO 模型

用的是 Ultralytics 官方 **YOLOv8n 預訓練模型**（COCO 資料集），COCO 本身就有 `dog`（第 16 類），
所以不用自己訓練：偵測到 dog → 是小狗；沒偵測到 → 不是小狗。權重檔 `yolov8n.pt` 第一次執行時會自動下載。

```powershell
pip install -r requirements.txt
```

```powershell
# 電腦鏡頭（預設 = CAM-03 運動場），每 10 秒有看到狗就上傳，按 Q 結束
python detector/detect_dogs.py

# 只測試辨識、不上傳
python detector/detect_dogs.py --no-report

# 單張圖片：印出「是小狗 / 不是小狗」
python detector/detect_dogs.py --source dog.jpg --no-report

# 影片檔
python detector/detect_dogs.py --source dogs.mp4 --camera-id "CAM-02" --lat 24.1213 --lng 120.6750
```

計數方式：用 YOLO 內建的追蹤器（ByteTrack）給每隻狗一個 ID，一個時間窗內同一隻狗只算一次。

## Firestore 資料格式

集合 `sightings`，每份文件是一次回報：

```json
{ "camera_id": "CAM-01 東側門", "lat": 24.1225, "lng": 120.6795, "dog_count": 2, "ts": 1765180800, "created_at": "<伺服器時間>" }
```

## 熱點分析方法

每支監測鏡頭是一個固定熱區（設定在 `src/lib/hotspotConfig.js` 的 `ZONES`）：

1. **鏡頭偵測**：所選時間範圍內（1 小時～7 天），鏡頭名稱相同或落在半徑 150 公尺內的回報，狗隻數加總成「隻次」。
2. **民眾通報**：浪浪回家「通報發現」與「刊登走失」裡動物種類是狗、最近 30 天內的通報，
   地點在監測點 300 公尺內的，算進最近的熱區（地址查出來的座標沒有鏡頭準，所以半徑比較大）。
3. **熱度** = 鏡頭隻次 + 民眾通報件數 × 5，依熱度排名；同分時照 `ZONES` 的順序。
4. 跟最熱的熱區比：60% 以上 = 高、30% 以上 = 中、其他 = 低，0 = 無。

天數、半徑、權重分別是 `REPORT_DAYS`、`REPORT_RADIUS_M`、`REPORT_WEIGHT`；`REPORT_WEIGHT` 設成 `0` 就只用鏡頭排名。
地圖上有**熱力圖**（鏡頭 + 通報的密度）、**熱區範圍**（虛線圓圈 + 排名）、**鏡頭位置**、**民眾通報點**（發／失），點通報點可以看通報內容。
`ZONES` 改成 `[]` 會改用網格演算法自動找熱區（不含民眾通報）。

## 注意

- 模擬鏡頭的位置與狗數都是隨機產生的，不是真實資料。
- 「隻次」：不同時間窗看到的同一隻狗會被重複算，所以數字代表出現頻率，不是實際有幾隻不同的狗。
- `serviceAccountKey.json` 是資料庫管理員金鑰，**不能外流**（已加進 `.gitignore`）。
- Mapbox 金鑰是 `pk.` 公開金鑰，本來就放在前端。建議到 Mapbox 帳號替它加上 URL 限制。
