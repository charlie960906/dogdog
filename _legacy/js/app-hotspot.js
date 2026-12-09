// 流浪狗熱點分析：YOLO 鏡頭回報（Firebase 即時同步）＋ 民眾通報／走失協尋（Google Sheets）→ 計算熱區 → Mapbox 地圖
import { initializeApp } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-app.js';
import { collection, getFirestore, onSnapshot, orderBy, query, where } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-firestore.js';
import { MAPBOX_CONFIG } from './config.js';
import { fetchCommunityReports } from './data.js';
import { cameraSummary, distanceM, findHotspots, heatGeojson, hourlyCounts, nearestZoneIndex, reportPointsGeojson, zoneHotspots } from './hotspot.js';
import {
  FIREBASE_CONFIG,
  HOTSPOT_CENTER,
  HOTSPOT_ZOOM,
  LEVEL_COLOR,
  LIVE_CAMERA_ID,
  REPORT_DAYS,
  REPORT_RADIUS_M,
  REPORT_WEIGHT,
  SIGHTINGS_COLLECTION,
  TIME_WINDOWS,
  ZONES,
} from './hotspot-config.js';
import { escapeHtml, initIcons, initPageShell, isDarkTheme, renderErrorAlert } from './theme.js';

initPageShell({ activePage: 'hotspot.html' });

const EMPTY_FC = { type: 'FeatureCollection', features: [] };
const LAYER_GROUPS = {
  heat: ['heat'],
  hotspots: ['hotspot-fill', 'hotspot-line', 'hotspot-label'],
  cameras: ['cameras', 'cameras-live'],
  reports: ['reports', 'reports-label'],
};
// 同一地點同時有「發現」和「走失」通報時用深紅色
const REPORT_COLOR = { found: '#D96B27', lost: '#C87D28', mixed: '#9A3412' };

const state = {
  hours: 24,
  sightings: [],
  reports: null, // null = 讀取中
  layers: { heat: true, hotspots: true, cameras: true, reports: true },
  data: null,
  map: null,
  mapReady: false,
  unsubscribe: null,
  pulseTimer: null,
};

const $ = (id) => document.getElementById(id);
const nowSec = () => Math.floor(Date.now() / 1000);

function fmtTime(ts) {
  return new Date(ts * 1000).toLocaleString('zh-TW', { hour12: false, month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function fmtDistance(m) {
  return m < 1000 ? `${Math.round(m)} 公尺` : `${(m / 1000).toFixed(m < 10000 ? 1 : 0)} 公里`;
}

// 通報日期是「2026/12/8」這種格式，轉成當天 0 點的時間戳（秒）
function reportDayTs(item) {
  const m = String(item.date || item.timestamp || '').match(/(\d{4})[/-](\d{1,2})[/-](\d{1,2})/);
  return m ? Math.floor(new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getTime() / 1000) : null;
}

// 只取「狗」而且有座標、在最近 REPORT_DAYS 天內的民眾通報與走失協尋
function pickDogReports(items, now) {
  const since = now - REPORT_DAYS * 86400;
  return items
    .filter((r) => r.animalType === '犬' && Number.isFinite(r.lat) && Number.isFinite(r.lon))
    .map((r) => ({ ...r, lng: r.lon, dayTs: reportDayTs(r) }))
    .filter((r) => r.dayTs === null || r.dayTs >= since)
    .map((r) => {
      const zi = nearestZoneIndex(ZONES, r.lat, r.lng, REPORT_RADIUS_M);
      const nearest = Math.min(...ZONES.map((z) => distanceM(z.lat, z.lng, r.lat, r.lng)));
      return { ...r, zoneCamera: zi >= 0 ? ZONES[zi].camera_id : null, distanceM: nearest };
    })
    .sort((a, b) => a.distanceM - b.distanceM);
}

// 監測點的鏡頭即使還沒有任何回報，也要顯示在地圖上（0 隻次）
function withZoneCameras(cams) {
  const seen = new Set(cams.map((c) => c.camera_id));
  const extra = ZONES.filter((z) => !seen.has(z.camera_id)).map((z) => ({ camera_id: z.camera_id, dogs: 0, reports: 0, lat: z.lat, lng: z.lng, last_ts: 0 }));
  return [...cams, ...extra];
}

function circlePolygon(lng, lat, radiusM, steps = 64) {
  const coords = [];
  const dLat = radiusM / 111320;
  const dLng = radiusM / (111320 * Math.cos((lat * Math.PI) / 180));
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * 2 * Math.PI;
    coords.push([lng + dLng * Math.cos(a), lat + dLat * Math.sin(a)]);
  }
  return { type: 'Polygon', coordinates: [coords] };
}

// ---------- 計算 ----------
function compute() {
  const now = nowSec();
  const inWindow = state.sightings.filter((s) => s.ts >= now - state.hours * 3600 && s.ts <= now + 300);
  const realCams = new Set(state.sightings.filter((s) => s.source === 'yolo').map((s) => s.camera_id));
  if (LIVE_CAMERA_ID) realCams.add(LIVE_CAMERA_ID);
  const dogReports = pickDogReports(state.reports || [], now);
  state.data = {
    inWindow,
    realCams,
    dogReports,
    reportsInZones: dogReports.filter((r) => r.zoneCamera).length,
    totalDogs: inWindow.reduce((a, s) => a + s.dog_count, 0),
    hotspots: ZONES.length
      ? zoneHotspots(inWindow, ZONES, dogReports, { reportWeight: REPORT_WEIGHT, reportRadius: REPORT_RADIUS_M })
      : findHotspots(inWindow),
    cameras: withZoneCameras(cameraSummary(inWindow)),
    hourly: hourlyCounts(inWindow, now, Math.min(state.hours, 168)),
  };
}

function refresh() {
  compute();
  renderStats();
  renderRanking();
  renderHourly();
  renderReports();
  updateMap();
}

// ---------- 畫面 ----------
function renderStats() {
  const d = state.data;
  $('hs-kpi-dogs').textContent = d.totalDogs.toLocaleString('zh-TW');
  $('hs-kpi-reports-label').textContent = `民眾通報的狗（近 ${REPORT_DAYS} 天）`;
  $('hs-kpi-reports').textContent = state.reports === null ? '…' : d.dogReports.length;
  $('hs-kpi-reports-note').textContent = state.reports === null ? '讀取中' : `其中 ${d.reportsInZones} 件在熱區 ${REPORT_RADIUS_M} 公尺內`;
  $('hs-kpi-zones').textContent = d.hotspots.length;
  $('hs-kpi-zones-note').textContent = `${d.cameras.length} 支鏡頭・每點半徑 150 公尺`;
  const top = d.hotspots[0];
  const hasTop = top && (top.score ?? top.dogs) > 0;
  $('hs-kpi-top').textContent = hasTop ? `#${top.rank}` : '—';
  $('hs-kpi-top-note').textContent = hasTop ? top.cameras.join('、') : '尚無偵測紀錄';
}

function renderRanking(flashRank = null) {
  const d = state.data;
  const list = $('hs-rank');
  if (!d.hotspots.length) {
    list.innerHTML = '<li class="text-sm text-base-content/60 py-8 text-center">這段時間內還沒有形成熱區。</li>';
    return;
  }
  list.innerHTML = d.hotspots
    .map((h) => {
      const live = h.cameras.some((c) => d.realCams.has(c));
      const dark = h.level === '低' || h.level === '無';
      return `<li>
        <button type="button" data-rank="${h.rank}" class="w-full text-left flex items-center gap-3 py-3 px-1 rounded-lg hover:bg-base-200 transition-colors cursor-pointer ${flashRank === h.rank ? 'hotspot-flash' : ''}">
          <span class="w-8 h-8 shrink-0 rounded-full text-xs font-bold flex items-center justify-center tabular-nums" style="background-color:${LEVEL_COLOR[h.level]};color:${dark ? '#1C1917' : '#FFFDF9'}">${h.rank}</span>
          <span class="min-w-0 flex-1">
            <span class="block text-sm font-semibold">熱區 #${h.rank}・等級 ${escapeHtml(h.level)}</span>
            ${h.reports > 0 ? `<span class="block text-xs text-accent font-medium">民眾通報 ${h.reports} 件</span>` : ''}
            <span class="block text-xs text-base-content/65 truncate">${h.cameras.map(escapeHtml).join('、')}${live ? '<span class="ml-1.5 font-semibold text-secondary">● 現場鏡頭</span>' : ''}</span>
          </span>
          <span class="text-right shrink-0">
            <span class="block tabular-nums text-sm font-bold">${h.dogs} 隻</span>
            ${h.reports > 0 ? `<span class="block tabular-nums text-[11px] text-base-content/60">熱度 ${h.score}</span>` : ''}
          </span>
        </button>
      </li>`;
    })
    .join('');
}

function renderHourly() {
  const hourly = state.data.hourly;
  const max = Math.max(1, ...hourly);
  $('hs-hourly').innerHTML = hourly
    .map(
      (v, i) =>
        `<div title="${hourly.length - i} 小時前～${hourly.length - i - 1} 小時前：${v} 隻次" class="flex-1 rounded-t bg-primary/75 hover:bg-primary transition-colors min-h-[2px]" style="height:${(v / max) * 100}%"></div>`
    )
    .join('');
  $('hs-hourly-start').textContent = `${hourly.length} 小時前`;
}

function renderReports() {
  const box = $('hs-reports');
  if (state.reports === null) return;
  const list = state.data.dogReports;
  if (!list.length) {
    box.innerHTML = `<p class="text-sm text-base-content/60 py-6 text-center">最近 ${REPORT_DAYS} 天還沒有民眾通報狗狗。</p>`;
    return;
  }
  box.innerHTML = `<ul class="grid grid-cols-1 md:grid-cols-2 gap-3">${list
    .map(
      (r) => `<li class="rounded-xl border border-base-content/10 bg-base-100 p-3 flex gap-3 items-start">
        <span class="w-8 h-8 shrink-0 rounded-full text-xs font-bold flex items-center justify-center" style="background-color:${REPORT_COLOR[r.source] || REPORT_COLOR.found};color:#FFFDF9">${r.source === 'lost' ? '失' : '發'}</span>
        <div class="min-w-0 flex-1">
          <p class="text-xs text-base-content/60">${escapeHtml(r.sourceLabel)}・${escapeHtml(r.date)}</p>
          <a href="pet.html?source=${encodeURIComponent(r.source)}&id=${encodeURIComponent(r.id)}" class="block text-sm font-semibold hover:text-primary truncate">${escapeHtml(r.name)}</a>
          <p class="text-xs text-base-content/65 truncate">${escapeHtml(r.location || r.city)}</p>
          <p class="text-xs mt-1">${
            r.zoneCamera
              ? `<span class="font-semibold text-secondary">已計入 ${escapeHtml(r.zoneCamera)} 熱區</span>`
              : `<span class="text-base-content/55">距最近監測點 ${fmtDistance(r.distanceM)}</span>`
          }</p>
        </div>
        <button type="button" data-fly="${r.lng},${r.lat}" class="btn btn-ghost btn-xs shrink-0" aria-label="在地圖上查看 ${escapeHtml(r.name)}">
          <i data-lucide="map-pinned" class="w-4 h-4"></i>地圖
        </button>
      </li>`
    )
    .join('')}</ul>`;
  initIcons();
}

function renderControls() {
  $('hotspot-window').innerHTML = TIME_WINDOWS.map(([v, label]) => `<option value="${v}" ${v === state.hours ? 'selected' : ''}>${label}</option>`).join('');
  $('hs-layers').innerHTML = [
    ['heat', '熱力圖'],
    ['hotspots', '熱區範圍'],
    ['cameras', '鏡頭位置'],
    ['reports', '民眾通報／走失協尋'],
  ]
    .map(
      ([key, label]) => `<label class="flex items-center justify-between gap-3 p-2.5 rounded-lg bg-base-200/70 cursor-pointer text-sm">
        <span>${label}</span>
        <input type="checkbox" data-layer="${key}" ${state.layers[key] ? 'checked' : ''} class="toggle toggle-sm toggle-primary" />
      </label>`
    )
    .join('');
  const dot = (bg, extra = '') => `<span class="w-3 h-3 rounded-full inline-block ${extra}" ${bg ? `style="background-color:${bg}"` : ''}></span>`;
  $('hs-legend').innerHTML = [
    [dot(LEVEL_COLOR.高), '高'],
    [dot(LEVEL_COLOR.中), '中'],
    [dot(LEVEL_COLOR.低), '低'],
    [dot(LEVEL_COLOR.無), '0（尚無）'],
    [dot('', 'border-2 border-secondary bg-secondary/20'), '現場 YOLO 鏡頭'],
    [dot(REPORT_COLOR.found), '通報發現'],
    [dot(REPORT_COLOR.lost), '走失協尋'],
  ]
    .map(([d, label]) => `<span class="inline-flex items-center gap-1.5">${d}${label}</span>`)
    .join('');
  $('hs-reports-desc').textContent = `最近 ${REPORT_DAYS} 天、有地點的狗狗通報，依離監測點的距離排序；${REPORT_RADIUS_M} 公尺內的會計入該熱區（1 件 = ${REPORT_WEIGHT} 隻次熱度）。`;
  $('hs-step3').textContent = `每個監測點是一個熱區。熱度 = 鏡頭偵測隻次 + 附近 ${REPORT_RADIUS_M} 公尺內的民眾通報／走失協尋 × ${REPORT_WEIGHT}，依熱度排名並分成高／中／低三級。`;
  $('hs-footnote').textContent = `※ ${LIVE_CAMERA_ID.split(' ')[0]} 使用電腦鏡頭實際辨識，不使用模擬資料；其餘監測點由模擬程式產生示範資料。`;
}

// ---------- 地圖 ----------
function addLayers(map) {
  ['heat', 'hotspots', 'hotspot-centers', 'cameras', 'reports'].forEach((id) => map.addSource(id, { type: 'geojson', data: EMPTY_FC }));
  map.addLayer({
    id: 'heat',
    type: 'heatmap',
    source: 'heat',
    paint: {
      'heatmap-weight': ['interpolate', ['linear'], ['get', 'dogs'], 0, 0, 6, 1],
      'heatmap-intensity': ['interpolate', ['linear'], ['zoom'], 12, 0.6, 17, 2],
      'heatmap-radius': ['interpolate', ['linear'], ['zoom'], 12, 12, 15, 30, 18, 70],
      'heatmap-opacity': 0.75,
      'heatmap-color': ['interpolate', ['linear'], ['heatmap-density'], 0, 'rgba(251,249,245,0)', 0.2, '#F3C98B', 0.4, '#E9A15A', 0.6, '#D96B27', 0.8, '#B3261E', 1, '#7F1D1D'],
    },
  });
  map.addLayer({ id: 'hotspot-fill', type: 'fill', source: 'hotspots', paint: { 'fill-color': ['get', 'color'], 'fill-opacity': 0.2 } });
  map.addLayer({ id: 'hotspot-line', type: 'line', source: 'hotspots', paint: { 'line-color': ['get', 'color'], 'line-width': 2.5, 'line-dasharray': [2, 1] } });
  map.addLayer({
    id: 'hotspot-label',
    type: 'symbol',
    source: 'hotspot-centers',
    layout: {
      'text-field': [
        'concat',
        '熱區 #',
        ['to-string', ['get', 'rank']],
        '\n',
        ['to-string', ['get', 'dogs']],
        ' 隻次',
        ['case', ['>', ['get', 'reports'], 0], ['concat', '・通報 ', ['to-string', ['get', 'reports']]], ''],
      ],
      'text-size': 13,
      'text-font': ['Open Sans Bold', 'Arial Unicode MS Bold'],
      'text-allow-overlap': true,
      'text-anchor': 'top',
      'text-offset': [0, 0.9],
    },
    // 深色底圖用淺色字，淺色底圖用深色字
    paint: isDarkTheme()
      ? { 'text-color': '#F3EFE6', 'text-halo-color': '#121714', 'text-halo-width': 2 }
      : { 'text-color': '#3b1a0a', 'text-halo-color': '#FBF9F5', 'text-halo-width': 2 },
  });
  map.addLayer({
    id: 'cameras-live',
    type: 'circle',
    source: 'cameras',
    filter: ['==', ['get', 'real'], true],
    paint: { 'circle-radius': 14, 'circle-color': 'rgba(31,94,59,0.15)', 'circle-stroke-color': '#2F8A57', 'circle-stroke-width': 3 },
  });
  map.addLayer({
    id: 'cameras',
    type: 'circle',
    source: 'cameras',
    paint: {
      'circle-radius': 6,
      'circle-color': ['case', ['==', ['get', 'real'], true], '#1F5E3B', '#292524'],
      'circle-stroke-color': '#FBF9F5',
      'circle-stroke-width': 2,
    },
  });
  map.addLayer({
    id: 'reports',
    type: 'circle',
    source: 'reports',
    paint: {
      'circle-radius': ['case', ['>', ['get', 'count'], 1], 11, 9],
      'circle-color': ['match', ['get', 'source'], 'lost', REPORT_COLOR.lost, 'mixed', REPORT_COLOR.mixed, REPORT_COLOR.found],
      'circle-stroke-color': '#FFFDF9',
      'circle-stroke-width': 2,
    },
  });
  map.addLayer({
    id: 'reports-label',
    type: 'symbol',
    source: 'reports',
    layout: { 'text-field': ['get', 'label'], 'text-size': 11, 'text-font': ['Open Sans Bold', 'Arial Unicode MS Bold'], 'text-allow-overlap': true },
    paint: { 'text-color': '#FFFDF9' },
  });
}

function updateMap() {
  const map = state.map;
  if (!map || !state.mapReady || !map.getSource('heat')) return;
  const d = state.data;
  // 熱力圖：鏡頭偵測（權重 = 隻數）＋ 民眾通報（權重 = REPORT_WEIGHT）
  const heat = heatGeojson(d.inWindow);
  d.dogReports.forEach((r) =>
    heat.features.push({ type: 'Feature', geometry: { type: 'Point', coordinates: [r.lng, r.lat] }, properties: { dogs: Math.max(REPORT_WEIGHT, 1) } })
  );
  map.getSource('heat').setData(heat);
  map.getSource('hotspots').setData({
    type: 'FeatureCollection',
    features: d.hotspots.map((h) => ({ type: 'Feature', geometry: circlePolygon(h.lng, h.lat, h.radius_m), properties: { ...h, color: LEVEL_COLOR[h.level] } })),
  });
  map.getSource('hotspot-centers').setData({
    type: 'FeatureCollection',
    features: d.hotspots.map((h) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [h.lng, h.lat] }, properties: { rank: h.rank, dogs: h.dogs, reports: h.reports || 0 } })),
  });
  map.getSource('cameras').setData({
    type: 'FeatureCollection',
    features: d.cameras.map((c) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [c.lng, c.lat] }, properties: { ...c, real: d.realCams.has(c.camera_id) } })),
  });
  map.getSource('reports').setData(reportPointsGeojson(d.dogReports));
  Object.entries(LAYER_GROUPS).forEach(([key, ids]) => ids.forEach((id) => map.setLayoutProperty(id, 'visibility', state.layers[key] ? 'visible' : 'none')));
}

function initMap() {
  mapboxgl.accessToken = MAPBOX_CONFIG.accessToken;
  const map = new mapboxgl.Map({
    container: 'hotspot-map',
    style: isDarkTheme() ? MAPBOX_CONFIG.styles.dark : MAPBOX_CONFIG.styles.light,
    center: HOTSPOT_CENTER,
    zoom: HOTSPOT_ZOOM,
    language: 'zh-Hant',
  });
  map.addControl(new mapboxgl.NavigationControl(), 'top-right');
  state.map = map;

  // 每次底圖載入（包含切換深淺色）都要重新加上自訂圖層
  map.on('style.load', () => {
    addLayers(map);
    state.mapReady = true;
    if (state.data) updateMap();
  });

  map.on('click', 'cameras', (e) => {
    const p = e.features[0].properties;
    new mapboxgl.Popup()
      .setLngLat(e.features[0].geometry.coordinates)
      .setHTML(
        `<div class="space-y-1"><p class="font-bold text-sm">${escapeHtml(p.camera_id)}</p>${
          p.real ? '<p class="text-xs font-semibold text-secondary">● 現場 YOLO 鏡頭</p>' : ''
        }<p class="text-xs opacity-80">偵測到 ${p.dogs} 隻次（${p.reports} 次回報）</p><p class="text-xs opacity-70">最後回報：${p.last_ts ? escapeHtml(fmtTime(p.last_ts)) : '尚無'}</p></div>`
      )
      .addTo(map);
  });
  map.on('click', 'reports', (e) => {
    const p = e.features[0].properties;
    const items = JSON.parse(p.items);
    new mapboxgl.Popup({ maxWidth: '280px' })
      .setLngLat(e.features[0].geometry.coordinates)
      .setHTML(
        `<div class="space-y-2">${items.length > 1 ? `<p class="text-xs opacity-70">這個地點有 ${items.length} 件通報</p>` : ''}${items
          .map(
            (it) =>
              `<div class="space-y-0.5"><p class="text-xs font-semibold" style="color:${REPORT_COLOR[it.source] || REPORT_COLOR.found}">${escapeHtml(it.sourceLabel)}・${escapeHtml(it.date)}</p><p class="font-bold text-sm">${escapeHtml(it.name)}</p><p class="text-xs opacity-80">${escapeHtml(it.location)}</p><a href="pet.html?source=${encodeURIComponent(it.source)}&id=${encodeURIComponent(it.id)}" class="btn btn-xs btn-primary mt-1">查看通報內容</a></div>`
          )
          .join('<hr class="opacity-15" />')}${items[0].zoneCamera ? `<p class="text-xs opacity-70">已計入 ${escapeHtml(items[0].zoneCamera)} 熱區</p>` : ''}</div>`
      )
      .addTo(map);
  });
  map.on('click', 'hotspot-fill', (e) => {
    if (map.queryRenderedFeatures(e.point, { layers: ['cameras', 'reports'] }).length) return;
    const p = e.features[0].properties;
    const cams = JSON.parse(p.cameras);
    new mapboxgl.Popup()
      .setLngLat(e.lngLat)
      .setHTML(
        `<div class="space-y-1"><p class="font-bold text-sm">熱區 #${p.rank}（等級：${escapeHtml(p.level)}）</p><p class="text-xs opacity-80">鏡頭 ${p.dogs} 隻次・民眾通報 ${p.reports} 件・熱度 ${p.score}</p><p class="text-xs opacity-70">鏡頭半徑約 ${p.radius_m} 公尺</p><p class="text-xs opacity-70">鏡頭：${cams.map(escapeHtml).join('、')}</p></div>`
      )
      .addTo(map);
  });
  ['cameras', 'hotspot-fill', 'reports'].forEach((id) => {
    map.on('mouseenter', id, () => (map.getCanvas().style.cursor = 'pointer'));
    map.on('mouseleave', id, () => (map.getCanvas().style.cursor = ''));
  });

  window.addEventListener('strayhome:themechange', (e) => {
    state.mapReady = false;
    map.setStyle(e.detail.dark ? MAPBOX_CONFIG.styles.dark : MAPBOX_CONFIG.styles.light);
  });
}

// ---------- 現場演示：新偵測通知 ----------
function announceLiveDetection(d) {
  const hs = state.data?.hotspots.find((h) => h.cameras.includes(String(d.camera_id)));
  const el = document.createElement('div');
  el.setAttribute('role', 'status');
  el.className = 'alert alert-success shadow-lg text-sm max-w-md';
  el.innerHTML = `<i data-lucide="camera" class="w-5 h-5 shrink-0"></i><div><p class="font-semibold">現場鏡頭偵測到 ${Number(d.dog_count)} 隻小狗！</p><p class="opacity-90 text-xs">${
    hs ? `${escapeHtml(d.camera_id)} → 熱區 #${hs.rank} 累計 ${hs.dogs} 隻次（等級 ${escapeHtml(hs.level)}）` : `${escapeHtml(d.camera_id)}・已上傳到 Firebase`
  }</p></div>`;
  const box = $('hs-toasts');
  box.prepend(el);
  while (box.children.length > 4) box.lastElementChild.remove();
  initIcons();
  setTimeout(() => el.remove(), 6000);

  if (hs) renderRanking(hs.rank);

  // 鏡頭光環閃爍 6 秒
  const map = state.map;
  clearInterval(state.pulseTimer);
  if (!map?.getLayer('cameras-live')) return;
  const start = performance.now();
  state.pulseTimer = setInterval(() => {
    const t = (performance.now() - start) / 1000;
    if (!map.getLayer('cameras-live')) return;
    if (t > 6) {
      clearInterval(state.pulseTimer);
      map.setPaintProperty('cameras-live', 'circle-radius', 14);
      return;
    }
    map.setPaintProperty('cameras-live', 'circle-radius', 14 + 12 * Math.abs(Math.sin(t * 3)));
  }, 50);
}

// ---------- Firebase：即時訂閱時間窗內的回報 ----------
const db = getFirestore(initializeApp(FIREBASE_CONFIG));

function setStatus(kind, lastSync) {
  $('hs-status-dot').className = `inline-block w-2 h-2 rounded-full ${kind === 'live' ? 'bg-success' : kind === 'error' ? 'bg-error' : 'bg-warning'}`;
  $('hs-status').textContent =
    kind === 'live' ? `Firebase 即時同步中・最後更新 ${fmtTime(lastSync)}` : kind === 'error' ? 'Firebase 連線失敗' : '連線 Firebase 中…';
}

function subscribe() {
  state.unsubscribe?.();
  setStatus('connecting');
  let firstSnapshot = true;
  const since = nowSec() - state.hours * 3600;
  const q = query(collection(db, SIGHTINGS_COLLECTION), where('ts', '>=', since), orderBy('ts'));
  // onSnapshot：資料一有新增，Firebase 就會自動推送過來，不用一直重新整理
  state.unsubscribe = onSnapshot(
    q,
    (snap) => {
      const lastSync = nowSec();
      state.sightings = snap.docs
        .map((doc) => doc.data())
        .filter((s) => typeof s.lat === 'number' && typeof s.lng === 'number' && typeof s.ts === 'number' && s.dog_count > 0)
        .map((s) => ({ camera_id: String(s.camera_id ?? '未命名'), lat: s.lat, lng: s.lng, dog_count: s.dog_count, ts: s.ts, source: s.source || 'sim' }));
      setStatus('live', lastSync);
      $('hs-error').innerHTML = '';
      refresh();
      if (!firstSnapshot) {
        snap.docChanges().forEach((ch) => {
          const d = ch.doc.data();
          if (ch.type === 'added' && d.source === 'yolo' && d.dog_count > 0 && d.ts >= lastSync - 300) announceLiveDetection(d);
        });
      }
      firstSnapshot = false;
    },
    (err) => {
      console.error(err);
      const hint = err.code === 'permission-denied' ? '（Firestore 規則不允許讀取，請檢查 firestore.rules）' : '';
      $('hs-error').innerHTML = renderErrorAlert(`讀取 Firebase 失敗：${err.message}${hint}`);
      initIcons();
      setStatus('error');
    }
  );
}

// ---------- 民眾通報（Google Sheets，不會即時推送；每 5 分鐘重新讀一次） ----------
async function loadReports(forceRefresh = false) {
  try {
    const res = await fetchCommunityReports({ forceRefresh });
    state.reports = res.items;
    $('hs-report-error').innerHTML = '';
  } catch (err) {
    state.reports = state.reports || [];
    $('hs-report-error').innerHTML = renderErrorAlert(`民眾通報讀取失敗：${err.message}`, 'hs-report-retry');
    $('hs-report-retry')?.addEventListener('click', () => loadReports(true));
    initIcons();
  }
  refresh();
}

// ---------- 事件 ----------
$('hotspot-window').addEventListener('change', (e) => {
  state.hours = Number(e.target.value);
  subscribe();
});
$('hs-layers').addEventListener('change', (e) => {
  const key = e.target.dataset.layer;
  if (!key) return;
  state.layers[key] = e.target.checked;
  updateMap();
});
$('hs-rank').addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-rank]');
  if (!btn) return;
  const h = state.data.hotspots.find((x) => x.rank === Number(btn.dataset.rank));
  if (h) state.map?.flyTo({ center: [h.lng, h.lat], zoom: 17 });
});
$('hs-rank').addEventListener('animationend', (e) => e.target.classList.remove('hotspot-flash'));
$('hs-reports').addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-fly]');
  if (!btn) return;
  const [lng, lat] = btn.dataset.fly.split(',').map(Number);
  if (!state.layers.reports) {
    state.layers.reports = true;
    renderControls();
    updateMap();
  }
  state.map?.flyTo({ center: [lng, lat], zoom: 16 });
  $('hotspot-map').scrollIntoView({ behavior: 'smooth', block: 'center' });
});

renderControls();
compute();
renderStats();
renderRanking();
renderHourly();
initIcons();
initMap();
subscribe();
loadReports();
// 時間窗會隨時間往前滑動，每分鐘重新計算一次
setInterval(refresh, 60 * 1000);
setInterval(() => loadReports(false), 5 * 60 * 1000);
