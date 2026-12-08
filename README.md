# 流浪狗辨識通報平台

YOLO 鏡頭判斷「是不是小狗」→ 把一段時間內看到幾隻狗上傳到 **Firebase Firestore** → 網站即時讀取、計算熱區 → 用 Mapbox 地圖顯示熱點。

```
[YOLO 鏡頭 / 模擬鏡頭] --上傳--> [Firebase Firestore: sightings] --即時讀取--> [網站：計算熱區 + Mapbox 地圖]
```

👉 **第一次使用請看 [Firebase設定教學.md](Firebase設定教學.md)**，照步驟做一次就好。
👉 **上台演示請看 [現場演示流程.md](現場演示流程.md)**：電腦鏡頭 = 熱區 #1（CAM-03 運動場）。

## 資料夾

| 路徑 | 說明 |
|---|---|
| `detector/detect_dogs.py` | 真的 YOLO 鏡頭：用電腦攝影機、影片或圖片辨識小狗並上傳 |
| `detector/simulate_cameras.py` | 模擬鏡頭：產生中興大學附近 8 支假鏡頭的資料並上傳（示範用） |
| `detector/firebase_store.py` | 上傳到 Firestore 的共用程式 |
| `web/` | 網站（Mapbox 地圖 + Firebase 讀取），設定在 `web/config.js` |
| `web/hotspot.js` | 熱點分析演算法（在瀏覽器裡計算） |
| `firestore.rules` | Firestore 安全規則：網站只能讀、不能寫 |
| `firebase.json` | Firebase Hosting 設定（把網站放上網路用） |
| `server/` | 舊版的本地伺服器，改用 Firebase 後**不再需要** |

## 設定好 Firebase 之後的日常使用

```powershell
python detector/simulate_cameras.py --reset --live
```
```powershell
python -m http.server 5050 --directory web
```

打開 <http://localhost:5050>。

## 部署到 Cloudflare Pages（網站上線）

網站在 `web/` 資料夾，是純靜態網頁（不用建置），資料直接從 Firebase 讀取。

1. 登入 <https://dash.cloudflare.com/> → 左邊「**Workers 和 Pages**」→「**建立**」→ 選「**Pages**」分頁 →「**連線到 Git**」。
2. 授權 GitHub，選這個專案的 repository →「開始設定」。
3. 建置設定：
   | 欄位 | 填什麼 |
   |---|---|
   | 生產分支 | `main` |
   | 架構預設 | `None`（無） |
   | 建置命令 | **留空** |
   | 建置輸出目錄 | `web` |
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
# 電腦鏡頭（預設 = 熱區 #1 的 CAM-03），每 10 秒有看到狗就上傳，按 Q 結束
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

1. 地圖切成約 150 公尺 × 150 公尺的網格。
2. 統計時間窗內（例如一天）每個網格出現的狗隻數。
3. 一格有 3 隻次以上就算「熱格」。
4. 相鄰（含斜角）的熱格合併成一個「熱區」。
5. 跟最大的熱區比：60% 以上 = 高、30% 以上 = 中、其他 = 低。

地圖上有兩種呈現：**熱力圖**（連續的密度）和**熱區範圍**（虛線圓圈 + 排名）。

## 注意

- 模擬鏡頭的位置與狗數都是隨機產生的，不是真實資料。
- 「隻次」：不同時間窗看到的同一隻狗會被重複算，所以數字代表出現頻率，不是實際有幾隻不同的狗。
- `serviceAccountKey.json` 是資料庫管理員金鑰，**不能外流**（已加進 `.gitignore`）。
- Mapbox 金鑰是 `pk.` 公開金鑰，本來就放在前端。建議到 Mapbox 帳號替它加上 URL 限制。
