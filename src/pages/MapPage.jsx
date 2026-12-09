import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import { ErrorAlert } from '../components/ui.jsx';
import { TAIWAN_CITIES } from '../lib/config.js';
import { fetchCommunityReports, fetchShelters } from '../lib/data.js';
import { calcDistanceKm, escapeHtml, getGoogleMapsNavUrl, getReportNavUrl, showToast } from '../lib/theme.js';
import { useAsync } from '../hooks/useAsync.js';
import { mapboxgl, useMapbox } from '../hooks/useMapbox.js';
import { useDocumentTitle } from '../hooks/useTheme.js';

async function loadAll() {
  const [sheltersRes, reportsRes] = await Promise.allSettled([fetchShelters(), fetchCommunityReports()]);
  const errors = [];
  const out = { shelters: [], found: [], lost: [], errors };
  if (sheltersRes.status === 'fulfilled') out.shelters = sheltersRes.value;
  else errors.push(sheltersRes.reason?.message || '收容所讀取失敗');
  if (reportsRes.status === 'fulfilled') {
    out.found = reportsRes.value.found;
    out.lost = reportsRes.value.lost;
    errors.push(...reportsRes.value.partialErrors);
  } else errors.push(reportsRes.reason?.message || '通報資料讀取失敗');
  return out;
}

function buildMarkerElement(color, label) {
  const el = document.createElement('div');
  el.className = 'w-6 h-6 rounded-full border-2 border-white shadow-md cursor-pointer flex items-center justify-center text-[10px] font-bold text-white';
  el.style.backgroundColor = color;
  el.textContent = label;
  return el;
}

// 通報：有經緯度用經緯度、沒有用地址；收容所用座標
const navUrlOf = (item) => item.navUrl || getGoogleMapsNavUrl(item.lon, item.lat, `${item.title} ${item.subtitle}`);
const hasCoords = (i) => i.lon !== null && i.lat !== null && i.lon !== undefined && i.lat !== undefined;

export default function MapPage() {
  useDocumentTitle('探索救援地圖 — 浪浪回家 Stray Home');
  const data = useAsync(loadAll);
  const [layers, setLayers] = useState({ shelters: true, found: true, lost: true });
  const [city, setCity] = useState('all');
  const [type, setType] = useState('all');
  const [keyword, setKeyword] = useState('');
  const [mode, setMode] = useState('map');
  const [userCoords, setUserCoords] = useState(null);
  const containerRef = useRef(null);
  const markersRef = useRef(new Map());
  const { mapRef, styleVersion } = useMapbox(containerRef);
  const d = data.data || { shelters: [], found: [], lost: [], errors: [] };

  const filtered = useMemo(() => {
    const combined = [];
    if (layers.shelters && type === 'all') {
      d.shelters.forEach((s) =>
        combined.push({
          kind: 'shelter', kindLabel: '公立收容所', color: '#1F5E3B', badge: '所', id: s.id, title: s.shelterName, city: s.city,
          subtitle: s.address, extra: s.openTime, phone: s.phone, lon: s.lon, lat: s.lat, detailHref: `/shelter?id=${encodeURIComponent(s.id)}`,
        })
      );
    }
    const addReports = (list, kind, kindLabel, color, badge) =>
      list.forEach((f) => {
        if (type !== 'all' && f.animalType !== type) return;
        combined.push({
          kind, kindLabel, color, badge, id: f.id, title: f.name, city: f.city, subtitle: f.location || f.city, extra: f.features, date: f.date,
          lon: f.lon, lat: f.lat, navUrl: getReportNavUrl(f), detailHref: `/pet?source=${kind}&id=${encodeURIComponent(f.id)}`,
        });
      });
    if (layers.found) addReports(d.found, 'found', '發現通報', '#D96B27', '發');
    if (layers.lost) addReports(d.lost, 'lost', '走失寵物', '#C87D28', '失');

    const kw = keyword.trim().toLowerCase();
    const list = combined.filter((item) => {
      if (city !== 'all' && item.city !== city) return false;
      if (kw && !`${item.title} ${item.city} ${item.subtitle} ${item.extra}`.toLowerCase().includes(kw)) return false;
      return true;
    });
    if (userCoords) {
      const dist = (i) => (i.lon && i.lat ? calcDistanceKm(userCoords.lon, userCoords.lat, i.lon, i.lat) : 99999);
      list.sort((a, b) => dist(a) - dist(b));
    }
    return list;
  }, [d, layers, city, type, keyword, userCoords]);

  const mappable = filtered.filter(hasCoords);

  // 地圖標記
  useEffect(() => {
    const map = mapRef.current;
    if (!map || styleVersion === 0) return undefined;
    const markers = new Map();
    mappable.forEach((item) => {
      const popupHtml = `
        <div class="min-w-[220px] space-y-1.5">
          <p class="text-xs font-semibold" style="color:${item.color}">${escapeHtml(item.kindLabel)} · ${escapeHtml(item.city || '')}</p>
          <p class="font-bold text-sm">${escapeHtml(item.title)}</p>
          <p class="text-xs opacity-75">${escapeHtml(item.subtitle || '')}</p>
          ${item.phone ? `<p class="text-xs opacity-75">電話：${escapeHtml(item.phone)}</p>` : ''}
          <div class="flex items-center gap-2 pt-2">
            <a href="${item.detailHref}" data-spa-link class="btn btn-xs btn-primary">查看詳情</a>
            <a href="${escapeHtml(navUrlOf(item))}" target="_blank" rel="noopener noreferrer" class="btn btn-xs btn-outline">Google Maps 導航</a>
          </div>
        </div>`;
      const marker = new mapboxgl.Marker({ element: buildMarkerElement(item.color, item.badge) })
        .setLngLat([item.lon, item.lat])
        .setPopup(new mapboxgl.Popup({ offset: 18 }).setHTML(popupHtml))
        .addTo(map);
      markers.set(`${item.kind}:${item.id}`, marker);
    });
    markersRef.current = markers;
    return () => markers.forEach((m) => m.remove());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filtered, styleVersion > 0]);

  useEffect(() => {
    if (mode === 'map') mapRef.current?.resize();
  }, [mode, mapRef]);

  const flyTo = (item) => {
    mapRef.current?.flyTo({ center: [item.lon, item.lat], zoom: 14 });
    markersRef.current.get(`${item.kind}:${item.id}`)?.togglePopup();
  };

  const locateMe = () => {
    if (!navigator.geolocation) {
      showToast('您的瀏覽器不支援地理定位功能', 'error');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords = { lon: pos.coords.longitude, lat: pos.coords.latitude };
        setUserCoords(coords);
        mapRef.current?.flyTo({ center: [coords.lon, coords.lat], zoom: 11 });
        showToast('已依據您的目前位置由近到遠排序據點');
      },
      () => showToast('無法取得您的定位權限', 'error')
    );
  };

  const layerToggle = (key, label, dot, cls, count) => (
    <label className="inline-flex items-center gap-2 cursor-pointer text-sm">
      <input type="checkbox" checked={layers[key]} onChange={(e) => setLayers((l) => ({ ...l, [key]: e.target.checked }))} className={`checkbox checkbox-sm ${cls}`} />
      <span className="w-3 h-3 rounded-full inline-block" style={{ backgroundColor: dot }}></span>
      <span>
        {label} (<span className="tabular-nums">{count}</span>)
      </span>
    </label>
  );

  return (
    <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-6">
        <div>
          <h1 className="font-display text-3xl font-bold">全台浪浪與收容所地圖</h1>
          <p className="text-sm text-base-content/70 mt-1">整合民眾發現通報、走失寵物與全台公立動物收容所，通報有經緯度就直接標記，沒有則依縣市與地點自動定位。</p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button type="button" onClick={locateMe} className="btn btn-sm btn-outline whitespace-nowrap shrink-0">
            <Icon name="locate-fixed" className="w-4 h-4" />
            <span>定位目前位置</span>
          </button>
          <div className="join border border-base-content/15 rounded-xl bg-base-200 p-1">
            <button type="button" onClick={() => setMode('map')} className={`btn btn-sm join-item whitespace-nowrap ${mode === 'map' ? 'btn-primary' : 'btn-ghost'}`}>
              地圖檢視
            </button>
            <button type="button" onClick={() => setMode('list')} className={`btn btn-sm join-item whitespace-nowrap ${mode === 'list' ? 'btn-primary' : 'btn-ghost'}`}>
              列表檢視
            </button>
          </div>
        </div>
      </div>

      <div className="surface-card p-4 sm:p-5 mb-6 space-y-4">
        <div className="flex flex-wrap items-center gap-4">
          {layerToggle('shelters', '公立收容所', '#1F5E3B', 'checkbox-secondary', d.shelters.length)}
          {layerToggle('found', '發現通報', '#D96B27', 'checkbox-primary', d.found.length)}
          {layerToggle('lost', '走失寵物', '#C87D28', 'checkbox-warning', d.lost.length)}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-base-content/10">
          <div>
            <label htmlFor="map-filter-city" className="block text-xs font-medium text-base-content/70 mb-1">
              篩選縣市
            </label>
            <select id="map-filter-city" value={city} onChange={(e) => setCity(e.target.value)} className="select select-bordered select-sm w-full">
              <option value="all">全台縣市</option>
              {TAIWAN_CITIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="map-filter-type" className="block text-xs font-medium text-base-content/70 mb-1">
              通報動物種類
            </label>
            <select id="map-filter-type" value={type} onChange={(e) => setType(e.target.value)} className="select select-bordered select-sm w-full">
              <option value="all">全部種類（含收容所）</option>
              <option value="犬">犬</option>
              <option value="貓">貓</option>
            </select>
          </div>
          <div>
            <label htmlFor="map-filter-keyword" className="block text-xs font-medium text-base-content/70 mb-1">
              關鍵字搜尋
            </label>
            <input id="map-filter-keyword" type="search" value={keyword} onChange={(e) => setKeyword(e.target.value)} placeholder="搜尋收容所名稱、地址、地點..." className="input input-bordered input-sm w-full" />
          </div>
        </div>
      </div>

      {d.errors.length > 0 && <ErrorAlert message={d.errors.join('；')} />}
      <p className="text-xs text-base-content/65 mb-3">
        {data.data ? `符合條件共 ${filtered.length} 筆，其中 ${mappable.length} 筆標記於地圖（通報有經緯度就用經緯度，沒有則依縣市與地點定位）。` : ''}
      </p>

      <div className={`${mode === 'map' ? '' : 'hidden'} grid grid-cols-1 lg:grid-cols-12 gap-6`}>
        <div className="lg:col-span-8">
          <div ref={containerRef} className="w-full h-[540px] rounded-2xl overflow-hidden border border-base-content/15"></div>
        </div>
        <aside className="lg:col-span-4 surface-card p-4 h-[540px] flex flex-col">
          <h2 className="font-display text-base font-bold pb-3 border-b border-base-content/10">顯示據點清單</h2>
          <div className="flex-1 overflow-y-auto divide-y divide-base-content/10 mt-2">
            {filtered.length === 0 ? (
              <p className="text-sm text-base-content/60 py-8 text-center">{data.loading ? '載入中...' : '沒有符合條件的據點或通報'}</p>
            ) : (
              filtered.map((item) => {
                const distText = userCoords && item.lon && item.lat ? ` · 距離約 ${calcDistanceKm(userCoords.lon, userCoords.lat, item.lon, item.lat).toFixed(1)} km` : '';
                return (
                  <div key={`${item.kind}:${item.id}`} className="py-3 pr-1 space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold" style={{ color: item.color }}>
                        {item.kindLabel} · {item.city}
                        {distText}
                      </span>
                      {item.lon && item.lat ? (
                        <button type="button" onClick={() => flyTo(item)} className="text-primary hover:underline cursor-pointer">
                          定位
                        </button>
                      ) : (
                        <span className="opacity-50">查無位置</span>
                      )}
                    </div>
                    <Link to={item.detailHref} className="block font-semibold text-sm hover:text-primary">
                      {item.title}
                    </Link>
                    <p className="text-xs text-base-content/70 line-clamp-2">{item.subtitle || item.extra || ''}</p>
                    <div className="flex gap-3 pt-1 text-xs">
                      <Link to={item.detailHref} className="underline">
                        查看詳情
                      </Link>
                      <a href={navUrlOf(item)} target="_blank" rel="noopener noreferrer" className="underline text-secondary">
                        Google Maps 導航
                      </a>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </aside>
      </div>

      {mode === 'list' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {filtered.length === 0 ? (
            <div className="col-span-full surface-card p-8 text-center text-sm text-base-content/65">沒有符合條件的項目</div>
          ) : (
            filtered.map((item) => (
              <article key={`${item.kind}:${item.id}`} className="surface-card p-5 flex flex-col justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold mb-1" style={{ color: item.color }}>
                    {item.kindLabel} · {item.city}
                  </p>
                  <h3 className="font-display text-lg font-bold">{item.title}</h3>
                  <p className="text-sm text-base-content/75 mt-1">{item.subtitle || ''}</p>
                  {item.extra && <p className="text-xs text-base-content/60 mt-2 line-clamp-2">{item.extra}</p>}
                </div>
                <div className="flex items-center justify-between gap-2 pt-3 border-t border-base-content/10">
                  <Link to={item.detailHref} className="btn btn-xs btn-primary">
                    查看詳情
                  </Link>
                  <a href={navUrlOf(item)} target="_blank" rel="noopener noreferrer" className="btn btn-xs btn-outline">
                    導航前往
                  </a>
                </div>
              </article>
            ))
          )}
        </div>
      )}
    </main>
  );
}
