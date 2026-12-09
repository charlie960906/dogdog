import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import { EmptyState, ErrorAlert, ReportCard, SkeletonCards } from '../components/ui.jsx';
import { TAIWAN_CITIES } from '../lib/config.js';
import { fetchCommunityReports } from '../lib/data.js';
import { escapeHtml, getReportNavUrl } from '../lib/theme.js';
import { useAsync } from '../hooks/useAsync.js';
import { mapboxgl, useMapbox } from '../hooks/useMapbox.js';
import { useDocumentTitle } from '../hooks/useTheme.js';

const DEFAULT_FILTERS = { source: 'all', type: 'all', city: 'all', keyword: '' };

function ReportsMap({ items }) {
  const containerRef = useRef(null);
  const { mapRef, styleVersion } = useMapbox(containerRef);
  const withCoords = items.filter((i) => i.lon !== null && i.lat !== null && Number.isFinite(i.lon) && Number.isFinite(i.lat));

  useEffect(() => {
    const map = mapRef.current;
    if (!map || styleVersion === 0) return undefined;
    const markers = withCoords.map((item) => {
      const color = item.source === 'lost' ? '#C87D28' : '#D96B27';
      const detailUrl = `/pet?source=${encodeURIComponent(item.source)}&id=${encodeURIComponent(item.id)}`;
      const popupHtml = `
        <div class="min-w-[200px] space-y-1.5">
          <p class="text-xs font-semibold text-primary">${escapeHtml(item.sourceLabel)} · ${escapeHtml(item.animalType)}</p>
          <p class="font-bold text-sm">${escapeHtml(item.name)}</p>
          <p class="text-xs opacity-75">${escapeHtml(item.city)} ${escapeHtml(item.location)}</p>
          <div class="flex items-center gap-2 pt-2">
            <a href="${detailUrl}" data-spa-link class="btn btn-xs btn-primary">詳細資料</a>
            <a href="${escapeHtml(getReportNavUrl(item))}" target="_blank" rel="noopener noreferrer" class="btn btn-xs btn-outline">導航</a>
          </div>
        </div>`;
      return new mapboxgl.Marker({ color }).setLngLat([item.lon, item.lat]).setPopup(new mapboxgl.Popup({ offset: 22 }).setHTML(popupHtml)).addTo(map);
    });
    if (withCoords.length > 0) {
      const bounds = new mapboxgl.LngLatBounds();
      withCoords.forEach((i) => bounds.extend([i.lon, i.lat]));
      map.fitBounds(bounds, { padding: 60, maxZoom: 13 });
    }
    return () => markers.forEach((m) => m.remove());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, styleVersion > 0]);

  return (
    <div>
      <div className="text-xs text-base-content/70 mb-3">
        目前篩選共 {items.length} 筆通報，其中 {withCoords.length} 筆已標記於地圖（有經緯度就用經緯度，沒有則依縣市與地點定位）。
      </div>
      <div ref={containerRef} className="w-full h-[520px] rounded-2xl overflow-hidden border border-base-content/15"></div>
    </div>
  );
}

export default function Reports() {
  useDocumentTitle('全部通報與協尋 — 浪浪回家 Stray Home');
  const [params] = useSearchParams();
  const initialSource = params.get('source');
  const [filters, setFilters] = useState({ ...DEFAULT_FILTERS, source: initialSource === 'found' || initialSource === 'lost' ? initialSource : 'all' });
  const [view, setView] = useState('list');
  const reports = useAsync(({ forceRefresh }) => fetchCommunityReports({ forceRefresh }));
  const all = reports.data?.items || [];

  const set = (key) => (e) => setFilters((f) => ({ ...f, [key]: e.target.value }));

  const filtered = useMemo(() => {
    const keyword = filters.keyword.trim().toLowerCase();
    return all.filter((item) => {
      if (filters.source !== 'all' && item.source !== filters.source) return false;
      if (filters.type !== 'all') {
        if (filters.type === '其他') {
          if (item.animalType === '犬' || item.animalType === '貓') return false;
        } else if (item.animalType !== filters.type) return false;
      }
      if (filters.city !== 'all' && item.city !== filters.city) return false;
      if (keyword) {
        const hay = `${item.name} ${item.city} ${item.location} ${item.features} ${item.animalType}`.toLowerCase();
        if (!hay.includes(keyword)) return false;
      }
      return true;
    });
  }, [all, filters]);

  const viewBtn = (mode, label) => (
    <button type="button" onClick={() => setView(mode)} className={`btn btn-sm join-item whitespace-nowrap shrink-0 ${view === mode ? 'btn-primary' : 'btn-ghost'}`}>
      {label}
    </button>
  );

  return (
    <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <nav className="text-xs text-base-content/60 mb-4">
        <Link to="/" className="hover:text-primary">
          首頁
        </Link>
        <span aria-hidden="true"> / </span>
        <span>全部通報與協尋</span>
      </nav>

      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-6">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold">全部通報與協尋</h1>
          <p className="text-sm text-base-content/70 mt-1">同步自 Google Sheets 民眾通報資料，聯絡方式受隱私保護不公開顯示。</p>
          <p className="text-xs text-base-content/60 mt-1 tabular-nums">
            {reports.data ? `共 ${filtered.length.toLocaleString('zh-TW')} 筆（全部 ${all.length.toLocaleString('zh-TW')} 筆）` : ''}
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <div className="join border border-base-content/15 rounded-xl bg-base-200 p-1">
            {viewBtn('list', '列表檢視')}
            {viewBtn('map', '地圖檢視')}
          </div>
          <button type="button" onClick={() => reports.reload(true)} className="btn btn-sm btn-outline whitespace-nowrap shrink-0">
            <Icon name="refresh-cw" className="w-4 h-4" />
            <span>重新整理</span>
          </button>
        </div>
      </div>

      <div className="surface-card p-4 sm:p-5 mb-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div>
            <label htmlFor="filter-source" className="block text-xs font-medium text-base-content/70 mb-1">
              通報類別
            </label>
            <select id="filter-source" value={filters.source} onChange={set('source')} className="select select-bordered select-sm w-full">
              <option value="all">全部類別</option>
              <option value="found">通報發現</option>
              <option value="lost">走失協尋</option>
            </select>
          </div>
          <div>
            <label htmlFor="filter-type" className="block text-xs font-medium text-base-content/70 mb-1">
              動物種類
            </label>
            <select id="filter-type" value={filters.type} onChange={set('type')} className="select select-bordered select-sm w-full">
              <option value="all">全部種類</option>
              <option value="犬">犬（狗）</option>
              <option value="貓">貓</option>
              <option value="其他">其他</option>
            </select>
          </div>
          <div>
            <label htmlFor="filter-city" className="block text-xs font-medium text-base-content/70 mb-1">
              縣市
            </label>
            <select id="filter-city" value={filters.city} onChange={set('city')} className="select select-bordered select-sm w-full">
              <option value="all">全台縣市</option>
              {TAIWAN_CITIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-2 lg:col-span-2">
            <label htmlFor="filter-keyword" className="block text-xs font-medium text-base-content/70 mb-1">
              關鍵字搜尋
            </label>
            <div className="flex gap-2">
              <input id="filter-keyword" type="search" value={filters.keyword} onChange={set('keyword')} placeholder="搜尋地點、特徵、寵物名字..." className="input input-bordered input-sm w-full" />
              <button type="button" onClick={() => setFilters(DEFAULT_FILTERS)} className="btn btn-sm btn-ghost whitespace-nowrap shrink-0">
                清除
              </button>
            </div>
          </div>
        </div>
      </div>

      <ErrorAlert message={reports.error} onRetry={() => reports.reload(true)} />
      {reports.data?.partialErrors?.length > 0 && <ErrorAlert message={`部分通報資料讀取失敗：${reports.data.partialErrors.join('；')}`} />}

      {view === 'map' ? (
        <ReportsMap items={filtered} />
      ) : reports.loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          <SkeletonCards count={6} />
        </div>
      ) : reports.error ? null : filtered.length === 0 ? (
        all.length === 0 ? (
          <EmptyState
            title="目前尚無民眾通報或走失協尋紀錄"
            description="資料表目前為空白狀態（真實讀取自 Google Sheets）。若您在路上發現需要幫助的浪浪或遺失毛孩，歡迎立即填寫表單通報。"
            ctaHref="/report-found"
            ctaLabel="立即通報發現"
          />
        ) : (
          <EmptyState title="沒有符合篩選條件的通報案件" description="請嘗試放寬縣市、類別或關鍵字條件，查看其他地區的通報紀錄。" />
        )
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {filtered.map((item) => (
            <ReportCard key={`${item.source}-${item.id}`} item={item} />
          ))}
        </div>
      )}
    </main>
  );
}
