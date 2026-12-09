import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import { EmptyState, ErrorAlert } from '../components/ui.jsx';
import { fetchCommunityReports } from '../lib/data.js';
import { useAsync } from '../hooks/useAsync.js';
import { useDocumentTitle } from '../hooks/useTheme.js';
import { ChartCard } from './Stats.jsx';

const extractYm = (str) => {
  const m = String(str || '').match(/^(\d{4})[/-](\d{1,2})/);
  return m ? `${m[1]}-${m[2].padStart(2, '0')}` : null;
};

function buildCharts({ items, found, lost }) {
  const dog = items.filter((i) => i.animalType === '犬').length;
  const cat = items.filter((i) => i.animalType === '貓').length;
  const cityMap = new Map();
  items.forEach((i) => cityMap.set(i.city || '未填寫', (cityMap.get(i.city || '未填寫') || 0) + 1));
  const cityEntries = Array.from(cityMap.entries()).sort((a, b) => b[1] - a[1]);

  const monthFound = new Map();
  const monthLost = new Map();
  const allMonths = new Set();
  const tally = (list, map) =>
    list.forEach((r) => {
      const ym = extractYm(r.date || r.timestamp);
      if (ym) {
        allMonths.add(ym);
        map.set(ym, (map.get(ym) || 0) + 1);
      }
    });
  tally(found, monthFound);
  tally(lost, monthLost);
  const months = Array.from(allMonths).sort();

  return {
    source: { labels: ['通報發現', '走失寵物'], datasets: [{ label: '案件數量', data: [found.length, lost.length] }] },
    species: { labels: ['犬（狗）', '貓', '其他'], data: [dog, cat, items.length - dog - cat] },
    city: {
      labels: cityEntries.length ? cityEntries.map((e) => e[0]) : ['暫無資料'],
      datasets: [{ label: '通報件數', data: cityEntries.length ? cityEntries.map((e) => e[1]) : [0] }],
      horizontal: true,
    },
    monthly: {
      labels: months.length ? months : ['暫無月份資料'],
      datasets: [
        { label: '發現通報', data: months.length ? months.map((m) => monthFound.get(m) || 0) : [0] },
        { label: '走失協尋', data: months.length ? months.map((m) => monthLost.get(m) || 0) : [0] },
      ],
    },
  };
}

function Kpi({ label, value, tone = '' }) {
  return (
    <div className="surface-card p-5">
      <p className="text-xs text-base-content/65">{label}</p>
      <p className={`text-2xl sm:text-3xl font-bold tabular-nums mt-1 ${tone}`}>{value.toLocaleString('zh-TW')}</p>
    </div>
  );
}

export default function StatsReports() {
  useDocumentTitle('本站通報統計 — 浪浪回家 Stray Home');
  const reports = useAsync(({ forceRefresh }) => fetchCommunityReports({ forceRefresh }));
  const d = reports.data || { items: [], found: [], lost: [], partialErrors: [] };
  const charts = useMemo(() => (reports.data ? buildCharts(reports.data) : null), [reports.data]);

  return (
    <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-6">
        <div>
          <p className="text-xs font-medium text-primary mb-1">民眾通報與走失協尋數據</p>
          <h1 className="font-display text-3xl font-bold">本站通報統計</h1>
          <p className="text-sm text-base-content/70 mt-1">僅統計本站 Google Sheets「通報發現」與「刊登走失」真實資料，與政府收容統計分開呈現。</p>
        </div>
        <div className="flex flex-wrap gap-2 shrink-0">
          <button type="button" onClick={() => reports.reload(true)} className="btn btn-sm btn-ghost whitespace-nowrap">
            <Icon name="refresh-cw" className="w-4 h-4" />
            <span>重新整理</span>
          </button>
          <Link to="/stats" className="btn btn-sm btn-outline whitespace-nowrap">
            查看政府收容統計
          </Link>
        </div>
      </div>

      <ErrorAlert message={reports.error} onRetry={() => reports.reload(true)} />
      {d.partialErrors?.length > 0 && <ErrorAlert message={d.partialErrors.join('；')} />}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        <Kpi label="總通報案件" value={d.items.length} />
        <Kpi label="路上發現通報" value={d.found.length} tone="text-primary" />
        <Kpi label="走失寵物協尋" value={d.lost.length} tone="text-accent" />
        <Kpi label="通報涵蓋縣市" value={new Set(d.items.map((i) => i.city).filter(Boolean)).size} tone="text-secondary" />
      </div>

      {reports.data && d.items.length === 0 && (
        <div className="mb-6">
          <EmptyState
            title="目前本站試算表尚無通報資料（真實 0 筆）"
            description="依嚴格誠實原則，本頁不會編造模擬統計數字。當民眾透過「通報發現」或「刊登走失」送出資料後，圖表將自動呈現即時統計。"
            ctaHref="/report-found"
            ctaLabel="立即新增一筆通報"
          />
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <ChartCard title="發現通報與走失協尋數量比較" type="bar" data={charts?.source} />
        <ChartCard title="狗貓動物比例" type="doughnut" data={charts?.species} />
        <ChartCard title="縣市通報分布" type="bar" data={charts?.city} />
        <ChartCard title="每月通報趨勢" type="line" data={charts?.monthly} />
      </div>
    </main>
  );
}
