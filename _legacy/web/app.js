// 網站主程式：從 Firebase Firestore 即時讀取鏡頭回報 → 計算熱區 → 畫在 Mapbox 地圖上
import { initializeApp } from "https://www.gstatic.com/firebasejs/12.19.0/firebase-app.js";
import {
  getFirestore,
  collection,
  query,
  where,
  orderBy,
  onSnapshot,
} from "https://www.gstatic.com/firebasejs/12.19.0/firebase-firestore.js";
import { findHotspots, zoneHotspots, heatGeojson, cameraSummary, hourlyCounts } from "./hotspot.js";

const cfg = window.APP_CONFIG;
const LEVEL_COLOR = { "高": "#d7301f", "中": "#fc8d59", "低": "#fdcc8a", "無": "#9ca3af" };
const ZONES = Array.isArray(cfg.ZONES) ? cfg.ZONES : [];

// 監測點的鏡頭即使還沒有任何回報，也要顯示在地圖上（0 隻次）
function withZoneCameras(cams) {
  const seen = new Set(cams.map((c) => c.camera_id));
  const extra = ZONES.filter((z) => !seen.has(z.camera_id)).map((z) => ({
    camera_id: z.camera_id, dogs: 0, reports: 0, lat: z.lat, lng: z.lng, last_ts: 0,
  }));
  return [...cams, ...extra];
}
const $ = (id) => document.getElementById(id);
const empty = { type: "FeatureCollection", features: [] };

// ---------- Firebase ----------
const firebaseReady = cfg.FIREBASE && cfg.FIREBASE.projectId && !cfg.FIREBASE.projectId.includes("你的");
const db = firebaseReady ? getFirestore(initializeApp(cfg.FIREBASE)) : null;

let sightings = []; // 目前訂閱到的所有回報
let unsubscribe = null;
let lastSync = null;
let firstSnapshot = true;

function subscribe() {
  if (unsubscribe) unsubscribe();
  firstSnapshot = true;
  const hours = Number($("window").value);
  const since = Math.floor(Date.now() / 1000) - hours * 3600;
  const q = query(collection(db, "sightings"), where("ts", ">=", since), orderBy("ts"));
  setStatus("連線 Firebase 中…");
  // onSnapshot：資料一有新增，Firebase 就會自動推送過來，不用一直重新整理
  unsubscribe = onSnapshot(
    q,
    (snap) => {
      sightings = snap.docs
        .map((d) => d.data())
        .filter((s) => typeof s.lat === "number" && typeof s.lng === "number" && typeof s.ts === "number" && s.dog_count > 0)
        .map((s) => ({ camera_id: String(s.camera_id ?? "未命名"), lat: s.lat, lng: s.lng, dog_count: s.dog_count, ts: s.ts, source: s.source || "sim" }));
      lastSync = Math.floor(Date.now() / 1000);
      showError("");
      render();

      // 現場鏡頭（YOLO）新上傳的資料 → 跳出通知 + 鏡頭閃爍
      if (!firstSnapshot) {
        for (const ch of snap.docChanges()) {
          const d = ch.doc.data();
          if (ch.type === "added" && d.source === "yolo" && d.dog_count > 0 && d.ts >= lastSync - 300) {
            announceLiveDetection(d);
          }
        }
      }
      firstSnapshot = false;
    },
    (err) => {
      console.error(err);
      const hint = err.code === "permission-denied" ? "（Firestore 規則不允許讀取，請檢查教學步驟 3）" : "";
      showError(`讀取 Firebase 失敗：${err.message}${hint}`);
      setStatus("Firebase 連線失敗");
    }
  );
}

// ---------- 地圖 ----------
mapboxgl.accessToken = cfg.MAPBOX_TOKEN;
const map = new mapboxgl.Map({
  container: "map",
  style: "mapbox://styles/mapbox/streets-v12",
  center: cfg.CENTER,
  zoom: cfg.ZOOM,
  language: "zh-Hant",
});
map.addControl(new mapboxgl.NavigationControl(), "top-right");
map.addControl(new mapboxgl.ScaleControl({ unit: "metric" }), "bottom-right");

// 以公尺為半徑，產生近似圓形的多邊形
function circlePolygon(lng, lat, radiusM, steps = 64) {
  const coords = [];
  const dLat = radiusM / 111320;
  const dLng = radiusM / (111320 * Math.cos((lat * Math.PI) / 180));
  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * 2 * Math.PI;
    coords.push([lng + dLng * Math.cos(t), lat + dLat * Math.sin(t)]);
  }
  return { type: "Polygon", coordinates: [coords] };
}

function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function fmtTime(ts) {
  return new Date(ts * 1000).toLocaleString("zh-TW", { hour12: false, month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

function showError(msg) {
  const el = $("error");
  el.textContent = msg;
  el.hidden = !msg;
}

function setStatus(msg) {
  $("updated").textContent = msg;
}

map.on("load", () => {
  map.addSource("heat", { type: "geojson", data: empty });
  map.addSource("hotspots", { type: "geojson", data: empty });
  map.addSource("hotspot-centers", { type: "geojson", data: empty });
  map.addSource("cameras", { type: "geojson", data: empty });

  map.addLayer({
    id: "heat",
    type: "heatmap",
    source: "heat",
    paint: {
      "heatmap-weight": ["interpolate", ["linear"], ["get", "dogs"], 0, 0, 6, 1],
      "heatmap-intensity": ["interpolate", ["linear"], ["zoom"], 12, 0.6, 17, 2],
      "heatmap-radius": ["interpolate", ["linear"], ["zoom"], 12, 12, 15, 30, 18, 70],
      "heatmap-opacity": 0.75,
      "heatmap-color": [
        "interpolate", ["linear"], ["heatmap-density"],
        0, "rgba(255,255,178,0)",
        0.2, "#fed976",
        0.4, "#feb24c",
        0.6, "#fd8d3c",
        0.8, "#f03b20",
        1, "#bd0026",
      ],
    },
  });

  map.addLayer({
    id: "hotspot-fill",
    type: "fill",
    source: "hotspots",
    paint: { "fill-color": ["get", "color"], "fill-opacity": 0.22 },
  });
  map.addLayer({
    id: "hotspot-line",
    type: "line",
    source: "hotspots",
    paint: { "line-color": ["get", "color"], "line-width": 2.5, "line-dasharray": [2, 1] },
  });
  map.addLayer({
    id: "hotspot-label",
    type: "symbol",
    source: "hotspot-centers",
    layout: {
      "text-field": ["concat", "熱區 #", ["to-string", ["get", "rank"]], "\n", ["to-string", ["get", "dogs"]], " 隻次"],
      "text-size": 13,
      "text-font": ["Open Sans Bold", "Arial Unicode MS Bold"],
      "text-allow-overlap": true,
      "text-anchor": "top",
      "text-offset": [0, 0.9],
    },
    paint: { "text-color": "#3b0a02", "text-halo-color": "#fff", "text-halo-width": 2 },
  });

  // 現場鏡頭（真的 YOLO 電腦鏡頭）外面加一圈綠色光環
  map.addLayer({
    id: "cameras-live",
    type: "circle",
    source: "cameras",
    filter: ["==", ["get", "real"], true],
    paint: {
      "circle-radius": 14,
      "circle-color": "rgba(22,163,74,0.15)",
      "circle-stroke-color": "#16a34a",
      "circle-stroke-width": 3,
    },
  });
  map.addLayer({
    id: "cameras",
    type: "circle",
    source: "cameras",
    paint: {
      "circle-radius": 6,
      "circle-color": ["case", ["==", ["get", "real"], true], "#16a34a", "#1f2937"],
      "circle-stroke-color": "#fff",
      "circle-stroke-width": 2,
    },
  });

  map.on("click", "cameras", (e) => {
    const p = e.features[0].properties;
    new mapboxgl.Popup()
      .setLngLat(e.features[0].geometry.coordinates)
      .setHTML(`<b>📷 ${esc(p.camera_id)}</b>${p.real ? "<br><span style='color:#16a34a'>● 現場 YOLO 鏡頭</span>" : ""}<br>偵測到 ${p.dogs} 隻次（${p.reports} 次回報）<br>最後回報：${p.last_ts ? esc(fmtTime(p.last_ts)) : "尚無"}`)
      .addTo(map);
  });
  map.on("click", "hotspot-fill", (e) => {
    if (map.queryRenderedFeatures(e.point, { layers: ["cameras"] }).length) return;
    const p = e.features[0].properties;
    const cams = JSON.parse(p.cameras);
    new mapboxgl.Popup()
      .setLngLat(e.lngLat)
      .setHTML(`<b>熱區 #${p.rank}（等級：${esc(p.level)}）</b><br>共 ${p.dogs} 隻次・半徑約 ${p.radius_m} 公尺<br>鏡頭：${cams.map(esc).join("、")}`)
      .addTo(map);
  });
  for (const id of ["cameras", "hotspot-fill"]) {
    map.on("mouseenter", id, () => (map.getCanvas().style.cursor = "pointer"));
    map.on("mouseleave", id, () => (map.getCanvas().style.cursor = ""));
  }

  // 圖層開關
  const toggles = { "layer-heat": ["heat"], "layer-hotspots": ["hotspot-fill", "hotspot-line", "hotspot-label"], "layer-cameras": ["cameras", "cameras-live"] };
  for (const [boxId, layers] of Object.entries(toggles)) {
    $(boxId).addEventListener("change", (e) => {
      for (const l of layers) map.setLayoutProperty(l, "visibility", e.target.checked ? "visible" : "none");
    });
  }

  if (!firebaseReady) {
    showError("還沒設定 Firebase：請依照「Firebase設定教學.md」步驟 4，把 firebaseConfig 貼到 web/config.js。");
    setStatus("尚未連線 Firebase");
    return;
  }
  $("window").addEventListener("change", subscribe);
  subscribe();
  // 時間窗會隨時間往前滑動，每分鐘重新計算一次
  setInterval(render, 60 * 1000);
});

map.on("error", (e) => {
  if (e && e.error && /401|403|access token/i.test(String(e.error.message || e.error.status))) {
    showError("Mapbox 金鑰無效或沒有權限，請檢查 web/config.js。");
  }
});

// ---------- 計算 + 畫面 ----------
function render() {
  if (!map.getSource("heat")) return;
  const hours = Number($("window").value);
  const now = Math.floor(Date.now() / 1000);
  const inWindow = sightings.filter((s) => s.ts >= now - hours * 3600 && s.ts <= now + 300);

  const data = {
    total_dogs: inWindow.reduce((a, s) => a + s.dog_count, 0),
    hotspots: ZONES.length ? zoneHotspots(inWindow, ZONES) : findHotspots(inWindow),
    cameras: withZoneCameras(cameraSummary(inWindow)),
    hourly: hourlyCounts(inWindow, now, Math.min(hours, 168)),
  };

  map.getSource("heat").setData(heatGeojson(inWindow));
  map.getSource("hotspots").setData({
    type: "FeatureCollection",
    features: data.hotspots.map((h) => ({
      type: "Feature",
      geometry: circlePolygon(h.lng, h.lat, h.radius_m),
      properties: { ...h, color: LEVEL_COLOR[h.level] },
    })),
  });
  map.getSource("hotspot-centers").setData({
    type: "FeatureCollection",
    features: data.hotspots.map((h) => ({
      type: "Feature",
      geometry: { type: "Point", coordinates: [h.lng, h.lat] },
      properties: { rank: h.rank, dogs: h.dogs },
    })),
  });
  // 有 YOLO 上傳紀錄、或是現場演示指定的鏡頭 → 標成「現場鏡頭」
  const realCams = new Set(sightings.filter((s) => s.source === "yolo").map((s) => s.camera_id));
  if (cfg.LIVE_CAMERA_ID) realCams.add(cfg.LIVE_CAMERA_ID);
  lastData = data;
  map.getSource("cameras").setData({
    type: "FeatureCollection",
    features: data.cameras.map((c) => ({
      type: "Feature",
      geometry: { type: "Point", coordinates: [c.lng, c.lat] },
      properties: { ...c, real: realCams.has(c.camera_id) },
    })),
  });

  renderPanel(data);
}

// ---------- 現場演示：新偵測通知 ----------
let lastData = null;
let pulseTimer = null;
function announceLiveDetection(d) {
  const hs = lastData && lastData.hotspots.find((h) => h.cameras.includes(String(d.camera_id)));
  const box = document.createElement("div");
  box.className = "toast";
  const title = document.createElement("b");
  title.textContent = `📷 現場鏡頭偵測到 ${d.dog_count} 隻小狗！`;
  const sub = document.createElement("div");
  sub.textContent = hs
    ? `${d.camera_id} → 熱區 #${hs.rank} 累計 ${hs.dogs} 隻次（等級 ${hs.level}）`
    : `${d.camera_id}・已上傳到 Firebase`;
  box.append(title, sub);
  $("toasts").prepend(box);
  setTimeout(() => box.classList.add("hide"), 6000);
  setTimeout(() => box.remove(), 6600);

  // 鏡頭光環閃爍 6 秒
  clearInterval(pulseTimer);
  const start = performance.now();
  pulseTimer = setInterval(() => {
    const t = (performance.now() - start) / 1000;
    if (t > 6) {
      clearInterval(pulseTimer);
      map.setPaintProperty("cameras-live", "circle-radius", 14);
      return;
    }
    map.setPaintProperty("cameras-live", "circle-radius", 14 + 12 * Math.abs(Math.sin(t * 3)));
  }, 50);

  // 對應的熱區排行閃一下
  if (hs) {
    const li = $("hotspot-list").children[hs.rank - 1];
    if (li) {
      li.classList.remove("flash");
      void li.offsetWidth;
      li.classList.add("flash");
    }
  }
}

function renderPanel(data) {
  $("stat-dogs").textContent = data.total_dogs;
  $("stat-hotspots").textContent = data.hotspots.length;
  $("stat-cameras").textContent = data.cameras.length;
  setStatus(`🟢 Firebase 即時同步中・最後更新 ${fmtTime(lastSync)}`);

  // 每小時長條圖
  const hourly = data.hourly;
  const max = Math.max(1, ...hourly);
  $("hourly").replaceChildren(
    ...hourly.map((v, i) => {
      const bar = document.createElement("div");
      bar.style.height = `${(v / max) * 100}%`;
      bar.title = `${hourly.length - i} 小時前～${hourly.length - i - 1} 小時前：${v} 隻次`;
      return bar;
    })
  );
  $("hourly-start").textContent = `${hourly.length} 小時前`;

  // 熱區排行
  $("hotspot-list").replaceChildren(
    ...data.hotspots.map((h) => {
      const li = document.createElement("li");
      const badge = document.createElement("span");
      badge.className = `badge ${h.level}`;
      badge.textContent = h.rank;
      const main = document.createElement("div");
      const title = document.createElement("div");
      title.className = "li-main";
      title.textContent = `熱區 #${h.rank}・等級 ${h.level}`;
      const sub = document.createElement("div");
      sub.className = "li-sub";
      sub.textContent = h.cameras.join("、");
      main.append(title, sub);
      const dogs = document.createElement("span");
      dogs.className = "li-dogs";
      dogs.textContent = `${h.dogs} 隻`;
      li.append(badge, main, dogs);
      li.addEventListener("click", () => map.flyTo({ center: [h.lng, h.lat], zoom: 17 }));
      return li;
    })
  );
  $("no-hotspots").hidden = data.hotspots.length > 0;
}
