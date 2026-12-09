// 流浪狗熱點分析設定：Firebase 專案、現場鏡頭與固定監測點

// Firebase 網頁應用程式設定（公開設定，本來就放在前端；寫入權限由 Firestore 規則鎖住，網站只能讀）
// Firebase 主控台 → 專案設定（齒輪）→ 一般設定 → 你的應用程式 → SDK 設定和配置
export const FIREBASE_CONFIG = {
  apiKey: 'AIzaSyCsqnXXX8zSpy_qEV6g9FhLw0BM1Fmwg28',
  authDomain: 'stray-dog-map.firebaseapp.com',
  projectId: 'stray-dog-map',
  storageBucket: 'stray-dog-map.firebasestorage.app',
  messagingSenderId: '19020754393',
  appId: '1:19020754393:web:a2d1003691f2adb51d3dc8',
  measurementId: 'G-08HW0LPSYK',
};

// 鏡頭回報存放的 Firestore 集合（要和 detector/firebase_store.py 的 COLLECTION 一樣）
export const SIGHTINGS_COLLECTION = 'sightings';

// 現場演示用的電腦鏡頭（要和 detector/demo_config.py 的 camera_id 一樣），地圖上會用綠色光環標出來
export const LIVE_CAMERA_ID = 'CAM-03 運動場';

// 固定熱區（監測點）：沒有資料時也會顯示在地圖上，次數從 0 開始累加。
// 排名依熱度（鏡頭隻次 + 民眾通報 × REPORT_WEIGHT）；熱度一樣時照這裡的順序，所以 CAM-03（電腦鏡頭）同分時排前面。
// 回報的鏡頭名稱相同、或位置在半徑內，就算進這個熱區。
// 想改回「自動找熱區」（網格演算法），把 ZONES 改成 [] 即可。
export const ZONES = [
  { camera_id: 'CAM-03 運動場', lat: 24.1175, lng: 120.676, radius_m: 150 },
  { camera_id: 'CAM-01 東側門', lat: 24.1225, lng: 120.6795, radius_m: 150 },
  { camera_id: 'CAM-05 校外街口', lat: 24.129, lng: 120.681, radius_m: 150 },
  { camera_id: 'CAM-02 圖書館旁', lat: 24.1213, lng: 120.675, radius_m: 150 },
  { camera_id: 'CAM-06 市場周邊', lat: 24.115, lng: 120.683, radius_m: 150 },
  { camera_id: 'CAM-04 宿舍區', lat: 24.1255, lng: 120.672, radius_m: 150 },
  { camera_id: 'CAM-07 公園', lat: 24.13, lng: 120.669, radius_m: 150 },
  { camera_id: 'CAM-08 停車場', lat: 24.117, lng: 120.67, radius_m: 150 },
];

// 地圖初始中心：國立中興大學
export const HOTSPOT_CENTER = [120.676, 24.1225];
export const HOTSPOT_ZOOM = 14.6;

// 熱區等級顏色（配合浪浪回家的暖色系）
export const LEVEL_COLOR = { 高: '#B3261E', 中: '#D96B27', 低: '#E9B872', 無: '#A8A29E' };

export const TIME_WINDOWS = [
  [1, '最近 1 小時'],
  [6, '最近 6 小時'],
  [24, '最近 24 小時（一天）'],
  [72, '最近 3 天'],
  [168, '最近 7 天'],
];

// ---------- 結合民眾通報（浪浪回家「通報發現」與「刊登走失」試算表裡的狗） ----------
// 通報只有日期（沒有幾點幾分），所以另外看最近幾天，不跟著上面的小時時間窗
export const REPORT_DAYS = 30;
// 通報地址是用文字查出來的座標，沒有鏡頭準，所以用比較大的半徑歸到最近的熱區
export const REPORT_RADIUS_M = 300;
// 一件民眾通報在熱度分數裡等於「每小時平均幾隻」；熱區狗數是每小時平均（約 4～10 隻），所以權重用 1。設成 0 就只用鏡頭排名
export const REPORT_WEIGHT = 1;
