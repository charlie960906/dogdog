# Firebase 設定教學（一步一步）

完成後的資料流程：

```
YOLO 鏡頭 / 模擬鏡頭 (Python)
   │  用「服務帳戶金鑰」上傳 → Firestore 的 sightings 集合
   ▼
Firebase Cloud Firestore（雲端資料庫）
   │  網站用 onSnapshot 即時讀取（有新資料會自動推送）
   ▼
網站（Mapbox 地圖）在瀏覽器裡計算熱區並顯示
```

> Firebase 介面偶爾會改版，按鈕名稱可能和下面寫的有一點不同，找意思最接近的就可以。

---

## 步驟 1：建立 Firebase 專案

1. 用 Google 帳號登入 <https://console.firebase.google.com/>。
2. 按「建立專案」（或「新增專案」）。
3. 專案名稱輸入例如 `stray-dog-map`，記下下面顯示的**專案 ID**（之後會用到）。
4. 「Google Analytics」可以關掉（這個作業用不到），按「建立專案」，等它跑完。

## 步驟 2：建立 Firestore 資料庫

1. 左邊選單 →「建構 (Build)」→「Firestore Database」→「建立資料庫」。
2. 如果有版本選項，選 **Standard（標準版）**。
3. 位置選 **`asia-east1`（台灣）**。⚠️ 位置建立後就不能改。
4. 選「**以正式版模式啟動**（production mode）」→「建立」。

## 步驟 3：設定安全規則（誰可以讀、誰可以寫）

1. 在 Firestore Database 頁面上方點「**規則**」分頁。
2. 把裡面全部刪掉，貼上專案資料夾裡 [`firestore.rules`](firestore.rules) 的內容：

   ```
   rules_version = '2';
   service cloud.firestore {
     match /databases/{database}/documents {
       match /sightings/{id} {
         allow read: if true;
         allow write: if false;
       }
       match /{document=**} {
         allow read, write: if false;
       }
     }
   }
   ```
3. 按「**發布**」。

意思是：**任何人（網站）都可以讀**流浪狗資料，但**不能從網頁寫入或刪除**。
鏡頭程式是用服務帳戶金鑰（管理員身分）上傳的，不受這個規則限制，所以只有鏡頭能新增資料。

## 步驟 4：把網站連到 Firebase（firebaseConfig）

1. 左上角齒輪 ⚙️ →「**專案設定**」→「一般」分頁，往下拉到「你的應用程式」。
2. 點 **`</>`（網頁）** 圖示。
3. 應用程式暱稱輸入 `web`。「Firebase Hosting」**先不用勾**，按「註冊應用程式」。
4. 畫面會出現一段程式碼，裡面有：
   ```js
   const firebaseConfig = {
     apiKey: "AIza....",
     authDomain: "stray-dog-map.firebaseapp.com",
     projectId: "stray-dog-map",
     storageBucket: "stray-dog-map.firebasestorage.app",
     messagingSenderId: "1234567890",
     appId: "1:1234567890:web:abcdef..."
   };
   ```
5. 打開專案的 [`src/lib/hotspotConfig.js`](src/lib/hotspotConfig.js)，把 `FIREBASE_CONFIG = { ... }` 大括號裡的內容換成你自己的這幾行，存檔。

> 這個 `apiKey` 不是密碼，本來就是放在網頁裡用的。真正保護資料的是步驟 3 的規則。

## 步驟 5：下載服務帳戶金鑰（給 Python 鏡頭上傳用）

1. 一樣在「專案設定」→「**服務帳戶**」分頁。
2. 確認選的是「Firebase Admin SDK」、語言 Python，按「**產生新的私密金鑰**」→「產生金鑰」。
3. 會下載一個 `.json` 檔，**改名成 `serviceAccountKey.json`**，放到專案資料夾最外層（跟 `README.md` 同一層）。

> ⚠️ 這個檔案等於資料庫的**管理員密碼**。不要上傳到 GitHub、不要傳給別人、不要放進報告。
> 專案裡的 `.gitignore` 已經設定好會忽略它。萬一外流，到同一頁把那把金鑰刪除再產生新的。

## 步驟 6：安裝 Python 套件

在專案資料夾開終端機：

```powershell
pip install firebase-admin
```

（要跑真的 YOLO 鏡頭的話再加 `pip install ultralytics`，或直接 `pip install -r requirements.txt`。）

## 步驟 7：上傳模擬資料到 Firebase

```powershell
python detector/simulate_cameras.py --reset
```

看到「已上傳過去 24 小時的模擬資料到 Firebase：xxx 筆回報」就成功了。
回到 Firebase 主控台 → Firestore Database →「資料」分頁，應該會看到 `sightings` 集合和很多文件。

想要地圖即時變化的話，加 `--live`（每 10 秒上傳一次，Ctrl+C 停止）：

```powershell
python detector/simulate_cameras.py --live --hours 0
```

## 步驟 8：在自己電腦打開網站

網站是 React 專案，**不能直接雙擊 index.html 開**，要用開發伺服器（需要 Node.js）。第一次先安裝套件：

```powershell
npm install
```
```powershell
npm run dev
```

打開 <http://localhost:5173/hotspot>。右上角時間選單下方出現綠點「Firebase 即時同步中」就代表成功。
這時候另一個終端機跑 `--live`，地圖上的數字會自己更新，不用重新整理。

## 步驟 9（選做）：把網站放上網路（Firebase Hosting）

讓老師、同學用網址就能看到。需要先裝 Node.js（你的電腦已經有）。

```powershell
npm install -g firebase-tools
```
```powershell
firebase login
```
```powershell
firebase use --add
```
（選你的專案，別名輸入 `default`）
```powershell
npm run build
```
```powershell
firebase deploy
```

完成後會顯示網址，例如 `https://stray-dog-map.web.app`。
專案裡的 `firebase.json` 已經設定好：網站資料夾是建置後的 `dist/`（每次部署前要先 `npm run build`），規則檔是 `firestore.rules`（之後改規則也可以用這個指令一起更新）。

> 如果你有替 Mapbox 金鑰加 URL 限制，記得把這個新網址也加進去。

---

## 用真的 YOLO 鏡頭上傳

```powershell
python detector/detect_dogs.py --source 0 --camera-id "CAM-01 東側門" --lat 24.1225 --lng 120.6795 --show
```

每 10 秒會把這段時間看到幾隻不同的狗上傳到 Firebase（沒看到狗就不上傳），網站會即時顯示。

## 常見問題

| 狀況 | 原因 / 解法 |
|---|---|
| Python 顯示「找不到 Firebase 金鑰」 | `serviceAccountKey.json` 沒放對位置或檔名不對（注意 Windows 可能藏了副檔名，變成 `serviceAccountKey.json.json`） |
| 網站顯示「讀取 Firebase 失敗」 | `src/lib/hotspotConfig.js` 的 `FIREBASE_CONFIG` 填錯，回到步驟 4 |
| 網站顯示 `permission-denied` | 步驟 3 的規則沒發布成功 |
| 網站一片空白 | 直接雙擊開了 index.html，要用步驟 8 的 `npm run dev` 開 |
| 地圖有出來但沒有任何熱點 | Firestore 裡沒資料，或資料都超過所選的時間範圍，重跑步驟 7 |

## 免費額度（Spark 方案）

Firestore 免費方案每天大約：**讀取 5 萬次、寫入 2 萬次、刪除 2 萬次**。
- 每一筆回報 = 1 次寫入；網站每打開一次，會讀取時間範圍內的每一筆（例如 24 小時約 200 筆 = 200 次讀取）。
- 所以 `--live` 預設 10 秒一次，展示時開就好，不要整天開著（整天開著可能超過每天 2 萬次寫入的上限）。
