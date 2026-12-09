// 平台設定
window.APP_CONFIG = {
  // Mapbox 公開金鑰（pk. 開頭，本來就是放在前端用的）。
  // 建議到 Mapbox 帳號的 Tokens 頁面替這把金鑰加上「URL 限制」，避免被別人拿去用。
  MAPBOX_TOKEN: "pk.eyJ1IjoiY2hhcmxpZTk2MDkwNiIsImEiOiJjbXd4NHBtZG0wOGQ5MnpwdmNncHIwa2QyIn0.ifA_ianIqcg4TCW6Ym3MzA",

  // Firebase 網頁應用程式設定：
  // Firebase 主控台 → 專案設定（齒輪）→ 一般設定 → 你的應用程式 → SDK 設定和配置 → 「設定」
  // 把那段 firebaseConfig 的內容整段貼過來取代下面這些（見「Firebase設定教學.md」步驟 4）。
  FIREBASE: {
    apiKey: "AIzaSyCsqnXXX8zSpy_qEV6g9FhLw0BM1Fmwg28",
    authDomain: "stray-dog-map.firebaseapp.com",
    projectId: "stray-dog-map",
    storageBucket: "stray-dog-map.firebasestorage.app",
    messagingSenderId: "19020754393",
    appId: "1:19020754393:web:a2d1003691f2adb51d3dc8",
    measurementId: "G-08HW0LPSYK",
  },

  // 現場演示用的電腦鏡頭（要和 detector/demo_config.py 的 camera_id 一樣），地圖上會用綠色光環標出來
  LIVE_CAMERA_ID: "CAM-03 運動場",

  // 固定熱區（監測點）：沒有資料時也會顯示在地圖上，次數從 0 開始累加。
  // 排名依狗數多寡；次數一樣時照這裡的順序，所以全部是 0 時 CAM-03（電腦鏡頭）就是熱區 #1。
  // 回報的鏡頭名稱相同、或位置在半徑內，就算進這個熱區。
  // 想改回「自動找熱區」（網格演算法），把 ZONES 改成 [] 即可。
  ZONES: [
    { camera_id: "CAM-03 運動場",   lat: 24.1175, lng: 120.6760, radius_m: 150 },
    { camera_id: "CAM-01 東側門",   lat: 24.1225, lng: 120.6795, radius_m: 150 },
    { camera_id: "CAM-05 校外街口", lat: 24.1290, lng: 120.6810, radius_m: 150 },
    { camera_id: "CAM-02 圖書館旁", lat: 24.1213, lng: 120.6750, radius_m: 150 },
    { camera_id: "CAM-06 市場周邊", lat: 24.1150, lng: 120.6830, radius_m: 150 },
    { camera_id: "CAM-04 宿舍區",   lat: 24.1255, lng: 120.6720, radius_m: 150 },
    { camera_id: "CAM-07 公園",     lat: 24.1300, lng: 120.6690, radius_m: 150 },
    { camera_id: "CAM-08 停車場",   lat: 24.1170, lng: 120.6700, radius_m: 150 },
  ],

  // 地圖初始中心：國立中興大學
  CENTER: [120.676, 24.1225],
  ZOOM: 14.6,
};
