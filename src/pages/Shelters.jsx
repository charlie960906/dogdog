import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import { EmptyState, ErrorAlert, SkeletonCards } from '../components/ui.jsx';
import { TAIWAN_CITIES } from '../lib/config.js';
import { fetchOpenAdoptAnimals, fetchShelters } from '../lib/data.js';
import { t } from '../lib/i18n.js';
import { calcDistanceKm, getGoogleMapsNavUrl, showToast } from '../lib/theme.js';
import { useAsync } from '../hooks/useAsync.js';
import { useDocumentTitle } from '../hooks/useTheme.js';

const ITINERARY_KEY = 'strayhome-itinerary';
const ITINERARY_MAX = 10; // Google Maps 網址最多 1 起點 + 9 中途點 + 終點

function loadItinerary() {
  try {
    const list = JSON.parse(localStorage.getItem(ITINERARY_KEY) || '[]');
    return Array.isArray(list) ? list.slice(0, ITINERARY_MAX) : [];
  } catch {
    return [];
  }
}

const hasCoords = (s) => Number.isFinite(s.lon) && Number.isFinite(s.lat) && s.lon !== 0 && s.lat !== 0;
const stopToMapsParam = (s) => (hasCoords(s) ? `${s.lat},${s.lon}` : `${s.shelterName} ${s.address}`);

// Google Maps 多點路線網址：未指定起點時，Google Maps 會以使用者目前位置為起點
function buildGoogleMapsRouteUrl(stops, userCoords) {
  const params = new URLSearchParams({ api: '1', travelmode: 'driving' });
  if (userCoords) params.set('origin', `${userCoords.lat},${userCoords.lon}`);
  params.set('destination', stopToMapsParam(stops[stops.length - 1]));
  if (stops.length > 1) params.set('waypoints', stops.slice(0, -1).map(stopToMapsParam).join('|'));
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

function estimateRouteKm(stops, userCoords) {
  const points = [];
  if (userCoords) points.push(userCoords);
  stops.forEach((s) => hasCoords(s) && points.push({ lon: s.lon, lat: s.lat }));
  let total = 0;
  for (let i = 1; i < points.length; i += 1) total += calcDistanceKm(points[i - 1].lon, points[i - 1].lat, points[i].lon, points[i].lat);
  return total;
}

async function loadData({ forceRefresh }) {
  const [sheltersRes, animalsRes] = await Promise.allSettled([fetchShelters({ forceRefresh }), fetchOpenAdoptAnimals({ forceRefresh })]);
  if (sheltersRes.status === 'rejected') throw new Error(sheltersRes.reason?.message || '無法讀取公立收容所資料');
  const adoptCounts = new Map();
  if (animalsRes.status === 'fulfilled') animalsRes.value.forEach((a) => adoptCounts.set(a.shelterName, (adoptCounts.get(a.shelterName) || 0) + 1));
  return { shelters: sheltersRes.value, adoptCounts };
}

export default function Shelters() {
  useDocumentTitle('全台公立收容所 — 浪浪回家 Stray Home');
  const data = useAsync(loadData);
  const [city, setCity] = useState('all');
  const [keyword, setKeyword] = useState('');
  const [userCoords, setUserCoords] = useState(null);
  const [itinerary, setItineraryState] = useState(loadItinerary);
  const shelters = data.data?.shelters || [];

  const setItinerary = (next) => {
    setItineraryState(next);
    try {
      localStorage.setItem(ITINERARY_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage errors
    }
  };

  // 移除已不存在的收容所
  useEffect(() => {
    if (!data.data) return;
    setItineraryState((list) => {
      const next = list.filter((id) => data.data.shelters.some((s) => s.id === id));
      try {
        localStorage.setItem(ITINERARY_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }, [data.data]);

  const stops = itinerary.map((id) => shelters.find((s) => s.id === id)).filter(Boolean);

  const list = useMemo(() => {
    const kw = keyword.trim().toLowerCase();
    const out = shelters.filter((s) => {
      if (city !== 'all' && s.city !== city) return false;
      if (kw && !`${s.shelterName} ${s.city} ${s.address} ${s.phone}`.toLowerCase().includes(kw)) return false;
      return true;
    });
    if (userCoords) {
      const dist = (s) => (s.lon && s.lat ? calcDistanceKm(userCoords.lon, userCoords.lat, s.lon, s.lat) : 99999);
      out.sort((a, b) => dist(a) - dist(b));
    }
    return out;
  }, [shelters, city, keyword, userCoords]);

  const toggleStop = (id) => {
    if (itinerary.includes(id)) {
      setItinerary(itinerary.filter((x) => x !== id));
    } else if (itinerary.length >= ITINERARY_MAX) {
      showToast(t(`路線最多 ${ITINERARY_MAX} 站`), 'info');
    } else {
      setItinerary([...itinerary, id]);
    }
  };

  const moveStop = (id, delta) => {
    const idx = itinerary.indexOf(id);
    const target = idx + delta;
    if (idx < 0 || target < 0 || target >= itinerary.length) return;
    const next = [...itinerary];
    [next[idx], next[target]] = [next[target], next[idx]];
    setItinerary(next);
  };

  // 最近鄰居法：從目前位置（或第一站）出發，每次走到最近的下一站
  const optimize = () => {
    const withCoords = stops.filter(hasCoords);
    const noCoords = stops.filter((s) => !hasCoords(s));
    if (withCoords.length < 2) {
      showToast(t('至少需要兩個有座標的收容所才能自動排序'), 'info');
      return;
    }
    const remaining = [...withCoords];
    const ordered = [];
    let current = userCoords || remaining.shift();
    if (!userCoords) ordered.push(current);
    while (remaining.length) {
      let bestIdx = 0;
      let bestDist = Infinity;
      remaining.forEach((s, i) => {
        const d = calcDistanceKm(current.lon, current.lat, s.lon, s.lat);
        if (d < bestDist) {
          bestDist = d;
          bestIdx = i;
        }
      });
      current = remaining.splice(bestIdx, 1)[0];
      ordered.push(current);
    }
    setItinerary([...ordered, ...noCoords].map((s) => s.id));
    showToast(t(userCoords ? '已從您目前位置排出最順路線' : '已從第一站排出最順路線'));
  };

  const locate = () => {
    if (!navigator.geolocation) {
      showToast('您的瀏覽器不支援地理定位', 'error');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setUserCoords({ lon: pos.coords.longitude, lat: pos.coords.latitude });
        showToast('已依您目前位置由近到遠排序收容所');
      },
      () => showToast('無法取得地理定位權限', 'error')
    );
  };

  const km = stops.length ? estimateRouteKm(stops, userCoords) : 0;

  return (
    <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <header className="mb-8">
        <p className="text-xs font-medium text-secondary mb-2">全台公立動物之家名錄</p>
        <h1 className="font-display text-3xl sm:text-4xl font-bold">尋找鄰近的公立收容所</h1>
        <p className="text-sm sm:text-base text-base-content/75 mt-3 max-w-2xl leading-relaxed">
          辦理領養或認領遺失寵物前，建議先確認各公立收容所的開放時間與聯絡電話，再透過 Google Maps 導航前往現場互動評估。
        </p>
      </header>

      <div className="surface-card p-4 sm:p-5 mb-6">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
          <div>
            <label htmlFor="shelters-city" className="block text-xs font-medium text-base-content/70 mb-1">
              縣市篩選
            </label>
            <select id="shelters-city" value={city} onChange={(e) => setCity(e.target.value)} className="select select-bordered select-sm w-full">
              <option value="all">全台縣市</option>
              {TAIWAN_CITIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="shelters-keyword" className="block text-xs font-medium text-base-content/70 mb-1">
              搜尋名稱或地址
            </label>
            <input id="shelters-keyword" type="search" value={keyword} onChange={(e) => setKeyword(e.target.value)} placeholder="輸入收容所名稱、鄉鎮區..." className="input input-bordered input-sm w-full" />
          </div>
          <div className="flex items-center justify-between sm:justify-end gap-2">
            <button type="button" onClick={locate} className="btn btn-sm btn-outline whitespace-nowrap">
              <Icon name="locate-fixed" className="w-4 h-4" />
              <span>依距離排序</span>
            </button>
            <Link to="/map" className="btn btn-sm btn-secondary whitespace-nowrap">
              地圖總覽
            </Link>
          </div>
        </div>
      </div>

      <section className="surface-card p-4 sm:p-5 mb-6" aria-labelledby="itinerary-title">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div>
            <h2 id="itinerary-title" className="font-semibold flex items-center gap-2">
              <Icon name="route" className="w-4 h-4 text-secondary" />
              <span>收容所參訪路線規劃</span>
            </h2>
            <p className="text-xs text-base-content/65 mt-1 leading-relaxed">在下方收容所卡片按「加入路線」，最多 10 站。可調整順序或自動排出最順路線，再一鍵開啟 Google Maps 導航。</p>
          </div>
          <div className="flex flex-wrap gap-2 shrink-0">
            {stops.length >= 2 && (
              <button type="button" onClick={optimize} className="btn btn-sm btn-outline whitespace-nowrap">
                <Icon name="sparkles" className="w-4 h-4" />
                <span>自動排序最短路線</span>
              </button>
            )}
            {stops.length > 0 && (
              <button type="button" onClick={() => setItinerary([])} className="btn btn-sm btn-ghost whitespace-nowrap">
                清空
              </button>
            )}
          </div>
        </div>
        <ol className="mt-4 space-y-2">
          {stops.length === 0 ? (
            <li className="rounded-xl border border-dashed border-base-content/20 p-4 text-center text-sm text-base-content/60">尚未加入任何收容所</li>
          ) : (
            stops.map((s, i) => (
              <li key={s.id} className="flex items-center gap-3 rounded-xl bg-base-200 px-3 py-2">
                <span className="w-7 h-7 shrink-0 rounded-full bg-secondary text-secondary-content text-xs font-bold flex items-center justify-center tabular-nums">{i + 1}</span>
                <div className="min-w-0 flex-1">
                  <Link to={`/shelter?id=${encodeURIComponent(s.id)}`} className="text-sm font-semibold hover:text-primary line-clamp-1">
                    {s.shelterName}
                  </Link>
                  <p className="text-xs text-base-content/60 line-clamp-1">{s.address || '未提供地址'}</p>
                </div>
                <div className="flex items-center gap-0.5 shrink-0">
                  <button type="button" onClick={() => moveStop(s.id, -1)} disabled={i === 0} className="btn btn-ghost btn-xs btn-square" aria-label="往前移" title="往前移">
                    <Icon name="chevron-up" className="w-4 h-4" />
                  </button>
                  <button type="button" onClick={() => moveStop(s.id, 1)} disabled={i === stops.length - 1} className="btn btn-ghost btn-xs btn-square" aria-label="往後移" title="往後移">
                    <Icon name="chevron-down" className="w-4 h-4" />
                  </button>
                  <button type="button" onClick={() => toggleStop(s.id)} className="btn btn-ghost btn-xs btn-square text-error" aria-label="移除" title="移除">
                    <Icon name="x" className="w-4 h-4" />
                  </button>
                </div>
              </li>
            ))
          )}
        </ol>
        {stops.length > 0 && (
          <div className="mt-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-xs text-base-content/65 tabular-nums">
              共 {stops.length} 站{km > 0 ? ` · 直線距離合計約 ${km.toFixed(1)} km` : ''}
              {userCoords ? '（含從目前位置出發）' : ''}
            </p>
            <a href={buildGoogleMapsRouteUrl(stops, userCoords)} target="_blank" rel="noopener noreferrer" className="btn btn-primary btn-sm whitespace-nowrap">
              <Icon name="navigation" className="w-4 h-4" />
              <span>用 Google Maps 開啟路線</span>
            </a>
          </div>
        )}
      </section>

      <ErrorAlert message={data.error} onRetry={() => data.reload(true)} />
      <p className="text-xs text-base-content/65 mb-4 tabular-nums">{data.data ? `顯示 ${list.length} 間公立動物收容所` : ''}</p>

      {data.loading && !data.data ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          <SkeletonCards count={6} photo={false} />
        </div>
      ) : data.error ? null : list.length === 0 ? (
        <EmptyState title="查無符合條件的收容所" description="請更換縣市或搜尋關鍵字。" />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {list.map((s) => {
            const detailUrl = `/shelter?id=${encodeURIComponent(s.id)}`;
            const inRoute = itinerary.includes(s.id);
            const adoptCount = data.data.adoptCounts.get(s.shelterName) || 0;
            const distText = userCoords && s.lon && s.lat ? ` · 距離約 ${calcDistanceKm(userCoords.lon, userCoords.lat, s.lon, s.lat).toFixed(1)} km` : '';
            return (
              <article key={s.id} className="surface-card surface-card-hover p-5 flex flex-col justify-between gap-4">
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 text-xs text-base-content/65">
                    <span className="font-semibold text-secondary">
                      {s.city || '台灣'}
                      {distText}
                    </span>
                    <span className="tabular-nums">開放認養 {adoptCount.toLocaleString('zh-TW')} 隻</span>
                  </div>
                  <h2 className="font-display text-lg font-bold">
                    <Link to={detailUrl} className="hover:text-primary transition-colors">
                      {s.shelterName}
                    </Link>
                  </h2>
                  <p className="text-sm text-base-content/75">{s.address || '未提供地址'}</p>
                  <p className="text-xs text-base-content/70 tabular-nums">電話：{s.phone || '未提供'}</p>
                  <p className="text-xs text-base-content/60 line-clamp-2">開放時間：{s.openTime || '請洽收容所公告'}</p>
                </div>
                <div className="flex items-center justify-between gap-2 pt-3 border-t border-base-content/10">
                  <Link to={detailUrl} className="btn btn-sm btn-primary whitespace-nowrap">
                    收容所詳情與動物
                  </Link>
                  <div className="flex items-center gap-2">
                    <button type="button" onClick={() => toggleStop(s.id)} aria-pressed={inRoute} className={`btn btn-sm whitespace-nowrap ${inRoute ? 'btn-secondary' : 'btn-ghost'}`}>
                      <Icon name={inRoute ? 'check' : 'plus'} className="w-4 h-4" />
                      <span>{inRoute ? '已在路線' : '加入路線'}</span>
                    </button>
                    <a href={getGoogleMapsNavUrl(s.lon, s.lat, `${s.shelterName} ${s.address}`)} target="_blank" rel="noopener noreferrer" className="btn btn-sm btn-outline whitespace-nowrap">
                      導航
                    </a>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </main>
  );
}
