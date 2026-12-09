// 流浪狗熱點分析：YOLO 鏡頭回報（Firebase 即時同步）＋ 民眾通報／走失協尋（Google Sheets）→ 計算熱區 → Mapbox 地圖
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { initializeApp, getApps } from 'firebase/app';
import { collection, getFirestore, onSnapshot, orderBy, query, where } from 'firebase/firestore';
import { Link } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import { ErrorAlert } from '../components/ui.jsx';
import { cameraSummary, coveredHours, distanceM, findHotspots, heatGeojson, hourlyCounts, nearestZoneIndex, reportPointsGeojson, zoneHotspots } from '../lib/hotspot.js';
import { fetchCommunityReports } from '../lib/data.js';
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
} from '../lib/hotspotConfig.js';
import { escapeHtml, isDarkTheme } from '../lib/theme.js';
import { mapboxgl, useMapbox } from '../hooks/useMapbox.js';
import { useDocumentTitle } from '../hooks/useTheme.js';
import { useAsync } from '../hooks/useAsync.js';

const EMPTY_FC = { type: 'FeatureCollection', features: [] };
const LAYER_GROUPS = {
  heat: ['heat'],
  hotspots: ['hotspot-fill', 'hotspot-line', 'hotspot-label'],
  cameras: ['cameras', 'cameras-live'],
  reports: ['reports', 'reports-label'],
};
// 同一地點同時有「發現」和「走失」通報時用深紅色
const REPORT_COLOR = { found: '#D96B27', lost: '#C87D28', mixed: '#9A3412' };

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

function fmtDistance(m) {
  return m < 1000 ? `${Math.round(m)} 公尺` : `${(m / 1000).toFixed(m < 10000 ? 1 : 0)} 公里`;
}

function getDb() {
  const app = getApps()[0] || initializeApp(FIREBASE_CONFIG);
  return getFirestore(app);
}

const nowSec = () => Math.floor(Date.now() / 1000);

function fmtTime(ts) {
  return new Date(ts * 1000).toLocaleString('zh-TW', { hour12: false, month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

// 監測點的鏡頭即使還沒有任何回報，也要顯示在地圖上（0 隻次）
function withZoneCameras(cams) {
  const seen = new Set(cams.map((c) => c.camera_id));
  const extra = ZONES.filter((z) => !seen.has(z.camera_id)).map((z) => ({ camera_id: z.camera_id, dogs: 0, reports: 0, lat: z.lat, lng: z.lng, last_ts: 0 }));
  return [...cams, ...extra];
}

// 以公尺為半徑，產生近似圓形的多邊形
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
        ' 隻/時',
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
  // 現場鏡頭（真的 YOLO 電腦鏡頭）外面加一圈綠色光環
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
  // 民眾通報／走失協尋的狗：方便和鏡頭區分，用較大的圓點加上「發」「失」字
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

function StatCard({ label, value, tone = '', note }) {
  return (
    <div className="surface-card p-5">
      <p className="text-xs text-base-content/65">{label}</p>
      <p className={`text-2xl sm:text-3xl font-bold tabular-nums mt-1 ${tone}`}>{value}</p>
      {note && <p className="text-xs text-base-content/55 mt-1">{note}</p>}
    </div>
  );
}

export default function Hotspot() {
  useDocumentTitle('流浪狗熱點分析 — 浪浪回家 Stray Home');
  const [hours, setHours] = useState(24);
  const [sightings, setSightings] = useState([]);
  const [status, setStatus] = useState({ kind: 'connecting', lastSync: null });
  const [error, setError] = useState('');
  const [tick, setTick] = useState(0);
  const [layers, setLayers] = useState({ heat: true, hotspots: true, cameras: true, reports: true });
  const community = useAsync(() => fetchCommunityReports(), []);
  const reloadCommunity = community.reload;
  const [toasts, setToasts] = useState([]);
  const [flashRank, setFlashRank] = useState(null);
  // 每小時偵測數圖表要看哪一支監視器（＝哪一個熱區）；'all' = 全部加總
  const [chartCam, setChartCam] = useState('all');

  const containerRef = useRef(null);
  const { mapRef, styleVersion } = useMapbox(containerRef, { center: HOTSPOT_CENTER, zoom: HOTSPOT_ZOOM, language: 'zh-Hant' });
  const dataRef = useRef(null);
  const pulseRef = useRef(null);

  // ---------- 計算：時間窗內的熱區、鏡頭與每小時數量 ----------
  const data = useMemo(() => {
    const now = nowSec();
    const inWindow = sightings.filter((s) => s.ts >= now - hours * 3600 && s.ts <= now + 300);
    const dogReports = pickDogReports(community.data?.items || [], now);
    const realCams = new Set(sightings.filter((s) => s.source === 'yolo').map((s) => s.camera_id));
    if (LIVE_CAMERA_ID) realCams.add(LIVE_CAMERA_ID);
    const avgHours = coveredHours(inWindow, now, hours);
    return {
      inWindow,
      realCams,
      totalDogs: inWindow.reduce((a, s) => a + s.dog_count, 0),
      avgHours,
      dogReports,
      reportsInZones: dogReports.filter((r) => r.zoneCamera).length,
      hotspots: ZONES.length
        ? zoneHotspots(inWindow, ZONES, dogReports, { reportWeight: REPORT_WEIGHT, reportRadius: REPORT_RADIUS_M, hours: avgHours })
        : findHotspots(inWindow),
      cameras: withZoneCameras(cameraSummary(inWindow)).map((c) => ({ ...c, avg: Math.round((c.dogs / avgHours) * 10) / 10 })),
      hourly: hourlyCounts(inWindow, now, Math.min(hours, 168)),
      // 每支監視器各自的每小時偵測數（每個熱區就是一支監視器）
      hourlyByCam: Object.fromEntries(
        [...new Set([...ZONES.map((z) => z.camera_id), ...inWindow.map((s) => s.camera_id)])].map((cam) => [
          cam,
          hourlyCounts(inWindow.filter((s) => s.camera_id === cam), now, Math.min(hours, 168)),
        ])
      ),
    };
    // tick：時間窗會隨時間往前滑動，每分鐘重新計算一次
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sightings, hours, tick, community.data]);
  dataRef.current = data;

  useEffect(() => {
    const id = setInterval(() => setTick((v) => v + 1), 60 * 1000);
    // 民眾通報存在 Google Sheets，不會即時推送；每 5 分鐘重新讀一次
    const rid = setInterval(() => reloadCommunity(false), 5 * 60 * 1000);
    return () => {
      clearInterval(id);
      clearInterval(rid);
    };
  }, [reloadCommunity]);

  // ---------- 現場演示：新偵測通知 ----------
  const announceLiveDetection = useCallback(
    (d) => {
      const hs = dataRef.current?.hotspots.find((h) => h.cameras.includes(String(d.camera_id)));
      const id = `${Date.now()}-${Math.random()}`;
      setToasts((list) => [
        {
          id,
          title: `現場鏡頭偵測到 ${d.dog_count} 隻小狗！`,
          sub: hs ? `${d.camera_id} → 熱區 #${hs.rank} 平均每小時 ${hs.dogs} 隻（等級 ${hs.level}）` : `${d.camera_id}・已上傳到 Firebase`,
        },
        ...list,
      ].slice(0, 4));
      setTimeout(() => setToasts((list) => list.filter((x) => x.id !== id)), 6000);

      if (hs) {
        setFlashRank(null);
        requestAnimationFrame(() => setFlashRank(hs.rank));
      }

      // 鏡頭光環閃爍 6 秒
      const map = mapRef.current;
      clearInterval(pulseRef.current);
      if (!map?.getLayer('cameras-live')) return;
      const start = performance.now();
      pulseRef.current = setInterval(() => {
        const t = (performance.now() - start) / 1000;
        if (!map.getLayer('cameras-live')) return;
        if (t > 6) {
          clearInterval(pulseRef.current);
          map.setPaintProperty('cameras-live', 'circle-radius', 14);
          return;
        }
        map.setPaintProperty('cameras-live', 'circle-radius', 14 + 12 * Math.abs(Math.sin(t * 3)));
      }, 50);
    },
    [mapRef]
  );

  useEffect(() => () => clearInterval(pulseRef.current), []);

  // ---------- Firebase：即時訂閱時間窗內的回報 ----------
  useEffect(() => {
    let firstSnapshot = true;
    setStatus((s) => ({ ...s, kind: 'connecting' }));
    const since = nowSec() - hours * 3600;
    const q = query(collection(getDb(), SIGHTINGS_COLLECTION), where('ts', '>=', since), orderBy('ts'));
    // onSnapshot：資料一有新增，Firebase 就會自動推送過來，不用一直重新整理
    const unsubscribe = onSnapshot(
      q,
      (snap) => {
        const lastSync = nowSec();
        setSightings(
          snap.docs
            .map((d) => d.data())
            .filter((s) => typeof s.lat === 'number' && typeof s.lng === 'number' && typeof s.ts === 'number' && s.dog_count > 0)
            .map((s) => ({ camera_id: String(s.camera_id ?? '未命名'), lat: s.lat, lng: s.lng, dog_count: s.dog_count, ts: s.ts, source: s.source || 'sim' }))
        );
        setStatus({ kind: 'live', lastSync });
        setError('');
        // 現場鏡頭（YOLO）新上傳的資料 → 跳出通知 + 鏡頭閃爍
        if (!firstSnapshot) {
          snap.docChanges().forEach((ch) => {
            const d = ch.doc.data();
            if (ch.type === 'added' && d.source === 'yolo' && d.dog_count > 0 && d.ts >= lastSync - 300) {
              setTimeout(() => announceLiveDetection(d), 0);
            }
          });
        }
        firstSnapshot = false;
      },
      (err) => {
        console.error(err);
        const hint = err.code === 'permission-denied' ? '（Firestore 規則不允許讀取，請檢查 firestore.rules）' : '';
        setError(`讀取 Firebase 失敗：${err.message}${hint}`);
        setStatus({ kind: 'error', lastSync: null });
      }
    );
    return () => unsubscribe();
  }, [hours, announceLiveDetection]);

  // ---------- 地圖：每次底圖載入完成就加上圖層與點擊事件 ----------
  useEffect(() => {
    const map = mapRef.current;
    if (!map || styleVersion === 0) return undefined;
    if (!map.getSource('heat')) addLayers(map);

    const onCamera = (e) => {
      const p = e.features[0].properties;
      new mapboxgl.Popup()
        .setLngLat(e.features[0].geometry.coordinates)
        .setHTML(
          `<div class="space-y-1"><p class="font-bold text-sm">${escapeHtml(p.camera_id)}</p>${
            p.real ? '<p class="text-xs font-semibold text-secondary">● 現場 YOLO 鏡頭</p>' : ''
          }<p class="text-xs opacity-80">這裡的流浪狗數量大約為 ${p.avg ?? 0} 隻（每小時平均）</p><p class="text-xs opacity-70">最後回報：${p.last_ts ? escapeHtml(fmtTime(p.last_ts)) : '尚無'}</p></div>`
        )
        .addTo(map);
    };
    const onZone = (e) => {
      if (map.queryRenderedFeatures(e.point, { layers: ['cameras', 'reports'] }).length) return;
      const p = e.features[0].properties;
      const cams = JSON.parse(p.cameras);
      new mapboxgl.Popup()
        .setLngLat(e.lngLat)
        .setHTML(
          `<div class="space-y-1"><p class="font-bold text-sm">熱區 #${p.rank}（等級：${escapeHtml(p.level)}）</p><p class="text-xs opacity-80">這裡的流浪狗數量大約為 ${p.dogs} 隻（每小時平均）</p><p class="text-xs opacity-70">民眾通報 ${p.reports} 件・熱度 ${p.score}</p><p class="text-xs opacity-70">鏡頭半徑約 ${p.radius_m} 公尺</p><p class="text-xs opacity-70">鏡頭：${cams.map(escapeHtml).join('、')}</p></div>`
        )
        .addTo(map);
    };
    const onReport = (e) => {
      const p = e.features[0].properties;
      const items = JSON.parse(p.items);
      new mapboxgl.Popup({ maxWidth: '280px' })
        .setLngLat(e.features[0].geometry.coordinates)
        .setHTML(
          `<div class="space-y-2">${items.length > 1 ? `<p class="text-xs opacity-70">這個地點有 ${items.length} 件通報</p>` : ''}${items
            .map(
              (it) =>
                `<div class="space-y-0.5"><p class="text-xs font-semibold" style="color:${REPORT_COLOR[it.source] || REPORT_COLOR.found}">${escapeHtml(it.sourceLabel)}・${escapeHtml(it.date)}</p><p class="font-bold text-sm">${escapeHtml(it.name)}</p><p class="text-xs opacity-80">${escapeHtml(it.location)}</p><a href="/pet?source=${encodeURIComponent(it.source)}&id=${encodeURIComponent(it.id)}" data-spa-link class="btn btn-xs btn-primary mt-1">查看通報內容</a></div>`
            )
            .join('<hr class="opacity-15" />')}${items[0].zoneCamera ? `<p class="text-xs opacity-70">已計入 ${escapeHtml(items[0].zoneCamera)} 熱區</p>` : ''}</div>`
        )
        .addTo(map);
    };
    const pointer = () => (map.getCanvas().style.cursor = 'pointer');
    const unpointer = () => (map.getCanvas().style.cursor = '');
    map.on('click', 'cameras', onCamera);
    map.on('click', 'hotspot-fill', onZone);
    map.on('click', 'reports', onReport);
    ['cameras', 'hotspot-fill', 'reports'].forEach((id) => {
      map.on('mouseenter', id, pointer);
      map.on('mouseleave', id, unpointer);
    });
    return () => {
      map.off('click', 'cameras', onCamera);
      map.off('click', 'hotspot-fill', onZone);
      map.off('click', 'reports', onReport);
      ['cameras', 'hotspot-fill', 'reports'].forEach((id) => {
        map.off('mouseenter', id, pointer);
        map.off('mouseleave', id, unpointer);
      });
    };
  }, [mapRef, styleVersion]);

  // 資料或圖層開關變動 → 更新地圖
  useEffect(() => {
    const map = mapRef.current;
    if (!map || styleVersion === 0 || !map.getSource('heat')) return;
    // 熱力圖：鏡頭偵測（權重 = 隻數）＋ 民眾通報（權重 = REPORT_WEIGHT）
    const heat = heatGeojson(data.inWindow);
    data.dogReports.forEach((r) =>
      heat.features.push({ type: 'Feature', geometry: { type: 'Point', coordinates: [r.lng, r.lat] }, properties: { dogs: Math.max(REPORT_WEIGHT, 1) } })
    );
    map.getSource('heat').setData(heat);
    map.getSource('reports').setData(reportPointsGeojson(data.dogReports));
    map.getSource('hotspots').setData({
      type: 'FeatureCollection',
      features: data.hotspots.map((h) => ({ type: 'Feature', geometry: circlePolygon(h.lng, h.lat, h.radius_m), properties: { ...h, color: LEVEL_COLOR[h.level] } })),
    });
    map.getSource('hotspot-centers').setData({
      type: 'FeatureCollection',
      features: data.hotspots.map((h) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [h.lng, h.lat] }, properties: { rank: h.rank, dogs: h.dogs, reports: h.reports || 0 } })),
    });
    map.getSource('cameras').setData({
      type: 'FeatureCollection',
      features: data.cameras.map((c) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [c.lng, c.lat] }, properties: { ...c, real: data.realCams.has(c.camera_id) } })),
    });
    Object.entries(LAYER_GROUPS).forEach(([key, ids]) => ids.forEach((id) => map.setLayoutProperty(id, 'visibility', layers[key] ? 'visible' : 'none')));
  }, [data, layers, mapRef, styleVersion]);

  const hourly = (chartCam !== 'all' && data.hourlyByCam[chartCam]) || data.hourly;
  const chartAvg = hourly.length ? Math.round((hourly.reduce((a, v) => a + v, 0) / hourly.length) * 10) / 10 : 0;
  const chartPeak = hourly.length ? Math.max(...hourly) : 0;
  // 選單：依熱區排名排列，沒有在熱區裡的鏡頭排最後
  const chartOptions = [
    ...data.hotspots.map((h) => [h.cameras[0], `熱區 #${h.rank}・${h.cameras[0]}`]),
    ...Object.keys(data.hourlyByCam)
      .filter((c) => !data.hotspots.some((h) => h.cameras.includes(c)))
      .map((c) => [c, c]),
  ];
  const windowLabel = (TIME_WINDOWS.find(([h]) => h === hours)?.[1] || `最近 ${hours} 小時`).replace(/（.*）/, '');
  const maxHourly = Math.max(1, ...hourly);
  const statusText =
    status.kind === 'live' ? `Firebase 即時同步中・最後更新 ${fmtTime(status.lastSync)}` : status.kind === 'error' ? 'Firebase 連線失敗' : '連線 Firebase 中…';

  return (
    <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-6">
        <div>
          <p className="text-xs font-medium text-secondary mb-1">AI 鏡頭辨識 × 民眾通報協尋 × Firebase 即時資料庫</p>
          <h1 className="font-display text-3xl font-bold">流浪狗熱點分析</h1>
          <p className="text-sm text-base-content/70 mt-1 max-w-3xl">
            校園監測鏡頭以 YOLO 模型辨識畫面中「是不是小狗」，每 10 秒把狗隻數上傳 Firebase；再結合民眾在本站上傳的「通報發現」與「走失協尋」，統計各監測點的出沒熱度，找出浪浪最常出現的熱區。
          </p>
        </div>
        <div className="flex flex-col items-start md:items-end gap-1.5 shrink-0">
          <label htmlFor="hotspot-window" className="sr-only">
            統計時間
          </label>
          <select id="hotspot-window" value={hours} onChange={(e) => setHours(Number(e.target.value))} className="select select-bordered select-sm">
            {TIME_WINDOWS.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          <p className="text-xs text-base-content/60 inline-flex items-center gap-1.5">
            <span className={`inline-block w-2 h-2 rounded-full ${status.kind === 'live' ? 'bg-success' : status.kind === 'error' ? 'bg-error' : 'bg-warning'}`}></span>
            <span>{statusText}</span>
          </p>
        </div>
      </div>

      <ErrorAlert message={error} />
      {community.error && <ErrorAlert title="民眾通報讀取失敗" message={community.error} onRetry={() => community.reload(true)} />}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <StatCard
          label="平均每小時偵測到的狗"
          value={`${Math.round((data.totalDogs / data.avgHours) * 10) / 10} 隻`}
          tone="text-primary"
          note={`${windowLabel}累計 ${data.totalDogs.toLocaleString('zh-TW')} 隻次`}
        />
        <StatCard
          label={`民眾通報的狗（近 ${REPORT_DAYS} 天）`}
          value={community.loading && !community.data ? '…' : `${data.dogReports.length} 件`}
          tone="text-secondary"
          note={`其中 ${data.reportsInZones} 件在監測熱區附近（${REPORT_RADIUS_M} 公尺內）`}
        />
        <StatCard
          label="監測熱區"
          value={`${data.hotspots.length} 處`}
          note={`${data.hotspots.filter((h) => h.dogs > 0).length} 處有狗出沒・每處半徑 150 公尺`}
        />
        <StatCard
          label="最熱區域"
          value={data.hotspots[0]?.dogs > 0 ? `${data.hotspots[0].dogs} 隻/時` : '—'}
          tone="text-accent"
          note={data.hotspots[0]?.dogs > 0 ? `#1 ${data.hotspots[0].cameras.join('、')}（每小時平均）` : '尚無偵測紀錄'}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 relative">
          <div ref={containerRef} className="w-full h-[560px] rounded-2xl overflow-hidden border border-base-content/15"></div>
          {/* 現場鏡頭偵測通知 */}
          <div className="absolute top-3 left-3 right-14 z-10 flex flex-col gap-2 pointer-events-none" aria-live="polite">
            {toasts.map((tst) => (
              <div key={tst.id} role="status" className="alert alert-success shadow-lg text-sm max-w-md">
                <Icon name="camera" className="w-5 h-5 shrink-0" />
                <div>
                  <p className="font-semibold">{tst.title}</p>
                  <p className="opacity-90 text-xs">{tst.sub}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        <aside className="lg:col-span-4 surface-card p-4 h-[560px] flex flex-col">
          <h2 className="font-display text-base font-bold pb-3 border-b border-base-content/10 flex items-center gap-2">
            <Icon name="flame" className="w-4 h-4 text-primary" />
            <span>熱區排行</span>
          </h2>
          <ol className="flex-1 overflow-y-auto divide-y divide-base-content/10 mt-1">
            {data.hotspots.length === 0 ? (
              <li className="text-sm text-base-content/60 py-8 text-center">這段時間內還沒有形成熱區。</li>
            ) : (
              data.hotspots.map((h) => {
                const live = h.cameras.some((c) => data.realCams.has(c));
                return (
                  <li key={h.cameras.join('|')}>
                    <button
                      type="button"
                      onClick={() => mapRef.current?.flyTo({ center: [h.lng, h.lat], zoom: 17 })}
                      onAnimationEnd={() => setFlashRank(null)}
                      className={`w-full text-left flex items-center gap-3 py-3 px-1 rounded-lg hover:bg-base-200 transition-colors cursor-pointer ${flashRank === h.rank ? 'hotspot-flash' : ''}`}
                    >
                      <span
                        className="w-8 h-8 shrink-0 rounded-full text-xs font-bold flex items-center justify-center tabular-nums"
                        style={{ backgroundColor: LEVEL_COLOR[h.level], color: h.level === '低' || h.level === '無' ? '#1C1917' : '#FFFDF9' }}
                      >
                        {h.rank}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-semibold">
                          熱區 #{h.rank}・等級 {h.level}
                        </span>
                        {h.reports > 0 && <span className="block text-xs text-accent font-medium">民眾通報 {h.reports} 件</span>}
                        <span className="block text-xs text-base-content/65 truncate">
                          {h.cameras.join('、')}
                          {live && <span className="ml-1.5 font-semibold text-secondary">● 現場鏡頭</span>}
                        </span>
                      </span>
                      <span className="text-right shrink-0">
                        <span className="block tabular-nums text-sm font-bold">{h.dogs} 隻/時</span>
                        {h.reports > 0 && <span className="block tabular-nums text-[11px] text-base-content/60">熱度 {h.score}</span>}
                      </span>
                    </button>
                  </li>
                );
              })
            )}
          </ol>
        </aside>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 mt-6">
        <section className="lg:col-span-8 surface-card p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <h2 className="font-display text-lg font-bold">每小時偵測數</h2>
            <label className="flex items-center gap-2 text-sm">
              <span className="text-base-content/65">監視器／熱區</span>
              <select value={chartCam} onChange={(e) => setChartCam(e.target.value)} className="select select-bordered select-sm max-w-[16rem]">
                <option value="all">全部監視器（加總）</option>
                {chartOptions.map(([cam, label]) => (
                  <option key={cam} value={cam}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <p className="text-xs text-base-content/65 mb-3 tabular-nums">
            {chartCam === 'all' ? '全部監視器' : chartCam}・平均每小時 {chartAvg} 隻・最高 {chartPeak} 隻
          </p>
          <div className="flex items-end gap-[2px] h-32" aria-label={`每小時偵測數長條圖（${chartCam === 'all' ? '全部監視器' : chartCam}）`}>
            {hourly.map((v, i) => (
              <div
                key={i}
                title={`${hourly.length - i} 小時前～${hourly.length - i - 1} 小時前：${v} 隻`}
                className="flex-1 rounded-t bg-primary/75 hover:bg-primary transition-colors min-h-[2px]"
                style={{ height: `${(v / maxHourly) * 100}%` }}
              ></div>
            ))}
          </div>
          <div className="flex justify-between text-xs text-base-content/60 mt-2 tabular-nums">
            <span>{hourly.length} 小時前</span>
            <span>現在</span>
          </div>
        </section>

        <section className="lg:col-span-4 surface-card p-5 space-y-4">
          <h2 className="font-display text-lg font-bold">圖層與圖例</h2>
          <div className="space-y-2">
            {[
              ['heat', '熱力圖'],
              ['hotspots', '熱區範圍'],
              ['cameras', '鏡頭位置'],
              ['reports', '民眾通報／走失協尋'],
            ].map(([key, label]) => (
              <label key={key} className="flex items-center justify-between gap-3 p-2.5 rounded-lg bg-base-200/70 cursor-pointer text-sm">
                <span>{label}</span>
                <input type="checkbox" checked={layers[key]} onChange={(e) => setLayers((l) => ({ ...l, [key]: e.target.checked }))} className="toggle toggle-sm toggle-primary" />
              </label>
            ))}
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-2 text-xs text-base-content/75 pt-1">
            {[
              ['高', '高'],
              ['中', '中'],
              ['低', '低'],
              ['無', '0（尚無）'],
            ].map(([level, label]) => (
              <span key={level} className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-full inline-block" style={{ backgroundColor: LEVEL_COLOR[level] }}></span>
                {label}
              </span>
            ))}
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-full inline-block border-2 border-secondary bg-secondary/20"></span>
              現場 YOLO 鏡頭
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-full inline-block" style={{ backgroundColor: REPORT_COLOR.found }}></span>
              通報發現
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-full inline-block" style={{ backgroundColor: REPORT_COLOR.lost }}></span>
              走失協尋
            </span>
          </div>
        </section>
      </div>

      <section className="surface-card p-5 sm:p-6 mt-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 mb-4">
          <div>
            <h2 className="font-display text-lg font-bold">民眾通報與走失協尋的狗</h2>
            <p className="text-sm text-base-content/65 mt-1">
              最近 {REPORT_DAYS} 天、有地點的狗狗通報，依離監測點的距離排序；{REPORT_RADIUS_M} 公尺內的會計入該熱區（1 件 = 每小時 {REPORT_WEIGHT} 隻的熱度）。
            </p>
          </div>
          <div className="flex gap-2 shrink-0">
            <Link to="/report-found" className="btn btn-sm btn-primary">
              <Icon name="camera" className="w-4 h-4" />
              通報看到的狗
            </Link>
            <Link to="/reports" className="btn btn-sm btn-outline">
              全部通報
            </Link>
          </div>
        </div>
        {community.loading && !community.data ? (
          <p className="text-sm text-base-content/60 py-6 text-center">讀取民眾通報中…</p>
        ) : data.dogReports.length === 0 ? (
          <p className="text-sm text-base-content/60 py-6 text-center">最近 {REPORT_DAYS} 天還沒有民眾通報狗狗。</p>
        ) : (
          <ul className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {data.dogReports.map((r) => (
              <li key={r.id} className="rounded-xl border border-base-content/10 bg-base-100 p-3 flex gap-3 items-start">
                <span
                  className="w-8 h-8 shrink-0 rounded-full text-xs font-bold flex items-center justify-center text-[#FFFDF9]"
                  style={{ backgroundColor: REPORT_COLOR[r.source] || REPORT_COLOR.found }}
                >
                  {r.source === 'lost' ? '失' : '發'}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-xs text-base-content/60">
                    {r.sourceLabel}・{r.date}
                  </p>
                  <Link to={`/pet?source=${encodeURIComponent(r.source)}&id=${encodeURIComponent(r.id)}`} className="block text-sm font-semibold hover:text-primary truncate">
                    {r.name}
                  </Link>
                  <p className="text-xs text-base-content/65 truncate">{r.location || r.city}</p>
                  <p className="text-xs mt-1">
                    {r.zoneCamera ? (
                      <span className="font-semibold text-secondary">已計入 {r.zoneCamera} 熱區</span>
                    ) : (
                      <span className="text-base-content/55">距最近監測點 {fmtDistance(r.distanceM)}</span>
                    )}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setLayers((l) => ({ ...l, reports: true }));
                    mapRef.current?.flyTo({ center: [r.lng, r.lat], zoom: 16 });
                    containerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                  }}
                  className="btn btn-ghost btn-xs shrink-0"
                  aria-label={`在地圖上查看 ${r.name}`}
                >
                  <Icon name="map-pinned" className="w-4 h-4" />
                  地圖
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="surface-card p-5 sm:p-6 mt-6">
        <h2 className="font-display text-lg font-bold mb-4">系統怎麼運作？</h2>
        <ol className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm">
          <li className="rounded-xl bg-base-200 p-4">
            <p className="text-xs font-semibold text-primary tabular-nums">STEP 1・鏡頭辨識</p>
            <p className="mt-1.5 text-base-content/75 leading-relaxed">YOLOv8 預訓練模型（COCO 類別「dog」）逐格判斷畫面中有沒有狗，並用 ByteTrack 追蹤，避免同一隻狗被重複計算。</p>
          </li>
          <li className="rounded-xl bg-base-200 p-4">
            <p className="text-xs font-semibold text-primary tabular-nums">STEP 2・上傳 Firebase</p>
            <p className="mt-1.5 text-base-content/75 leading-relaxed">每 10 秒把鏡頭編號、座標、時間與狗隻數寫入 Firestore；網站只有讀取權限，資料無法從網頁竄改。</p>
          </li>
          <li className="rounded-xl bg-base-200 p-4">
            <p className="text-xs font-semibold text-primary tabular-nums">STEP 3・結合民眾通報</p>
            <p className="mt-1.5 text-base-content/75 leading-relaxed">
              每個監測點是一個熱區。熱度 = 鏡頭平均每小時偵測隻數 + 附近 {REPORT_RADIUS_M} 公尺內的民眾通報／走失協尋 × {REPORT_WEIGHT}，依熱度排名並分成高／中／低三級。
            </p>
          </li>
        </ol>
        <p className="text-xs text-base-content/60 mt-4 leading-relaxed">
          ※ {LIVE_CAMERA_ID.split(' ')[0]} 使用電腦鏡頭實際辨識，不使用模擬資料；其餘監測點由模擬程式產生示範資料。
        </p>
      </section>
    </main>
  );
}
