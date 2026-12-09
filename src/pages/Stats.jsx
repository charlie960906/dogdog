import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import Chart from '../components/Chart.jsx';
import { ErrorAlert } from '../components/ui.jsx';
import { TAIWAN_CITIES } from '../lib/config.js';
import { fetchGovernmentAnimals } from '../lib/data.js';
import { useAsync } from '../hooks/useAsync.js';
import { useDocumentTitle } from '../hooks/useTheme.js';

function countBy(items, keyFn) {
  const map = new Map();
  items.forEach((item) => {
    const k = keyFn(item) || '未標示';
    map.set(k, (map.get(k) || 0) + 1);
  });
  return Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
}

function buildStats(list) {
  const validDays = list.map((a) => a.daysInShelter).filter((d) => d !== null && d >= 0);
  const typeEntries = countBy(list, (a) => a.animalType);
  const sexEntries = countBy(list, (a) => a.sex);
  const cityEntries = countBy(list.filter((a) => a.city), (a) => a.city).slice(0, 12);
  const breedEntries = countBy(list, (a) => a.breed).slice(0, 10);

  const buckets = [
    { label: '0–7 天', max: 7, count: 0 },
    { label: '8–30 天', max: 30, count: 0 },
    { label: '31–90 天', max: 90, count: 0 },
    { label: '91–365 天', max: 365, count: 0 },
    { label: '365 天以上', max: Infinity, count: 0 },
  ];
  validDays.forEach((d) => buckets.find((b) => d <= b.max).count++);

  const monthMap = new Map();
  list.forEach((a) => {
    const m = (a.intakeDate || '').match(/^(\d{4})[/-](\d{1,2})/);
    if (!m) return;
    const ym = `${m[1]}-${m[2].padStart(2, '0')}`;
    monthMap.set(ym, (monthMap.get(ym) || 0) + 1);
  });
  const monthEntries = Array.from(monthMap.entries()).sort((a, b) => a[0].localeCompare(b[0])).slice(-12);

  return {
    total: list.length,
    open: list.filter((a) => a.isOpenForAdoption).length,
    avgDays: validDays.length ? Math.round(validDays.reduce((s, d) => s + d, 0) / validDays.length) : 0,
    cities: new Set(list.map((a) => a.city).filter(Boolean)).size,
    type: { labels: typeEntries.map((e) => e[0]), data: typeEntries.map((e) => e[1]) },
    sex: { labels: sexEntries.map((e) => e[0]), data: sexEntries.map((e) => e[1]) },
    city: { labels: cityEntries.map((e) => e[0]), datasets: [{ label: '動物數', data: cityEntries.map((e) => e[1]) }], horizontal: true },
    breed: { labels: breedEntries.map((e) => e[0]), datasets: [{ label: '動物數', data: breedEntries.map((e) => e[1]) }], horizontal: true },
    days: { labels: buckets.map((b) => b.label), datasets: [{ label: '入所動物數', data: buckets.map((b) => b.count) }] },
    monthly: { labels: monthEntries.map((e) => e[0]), datasets: [{ label: '每月入所動物數', data: monthEntries.map((e) => e[1]), fill: true }] },
  };
}

function Kpi({ label, value, tone = '' }) {
  return (
    <div className="surface-card p-5">
      <p className="text-xs text-base-content/65">{label}</p>
      <p className={`text-2xl sm:text-3xl font-bold tabular-nums mt-1 ${tone}`}>{value}</p>
    </div>
  );
}

export function ChartCard({ title, height = 'h-72', type, data }) {
  return (
    <section className="surface-card p-5">
      <h2 className="font-display text-lg font-bold mb-4">{title}</h2>
      <div className={height}>{data && <Chart type={type} data={data} />}</div>
    </section>
  );
}

export default function Stats() {
  useDocumentTitle('政府收容統計 — 浪浪回家 Stray Home');
  const animals = useAsync(({ forceRefresh }) => fetchGovernmentAnimals({ forceRefresh }));
  const [scope, setScope] = useState('all');
  const [city, setCity] = useState('all');

  const s = useMemo(() => {
    if (!animals.data?.length) return null;
    return buildStats(animals.data.filter((a) => (scope !== 'open' || a.isOpenForAdoption) && (city === 'all' || a.city === city)));
  }, [animals.data, scope, city]);

  const fmt = (n) => (s ? n.toLocaleString('zh-TW') : '—');

  return (
    <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-6">
        <div>
          <p className="text-xs font-medium text-secondary mb-1">全國動物收容管理系統資料分析</p>
          <h1 className="font-display text-3xl font-bold">政府收容統計</h1>
          <p className="text-sm text-base-content/70 mt-1">本頁僅統計政府「全國收容公告」試算表資料，與本站民眾通報統計分開計算。</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <select value={scope} onChange={(e) => setScope(e.target.value)} className="select select-bordered select-sm" aria-label="統計範圍">
            <option value="all">全部收容公告</option>
            <option value="open">僅開放認養動物</option>
          </select>
          <select value={city} onChange={(e) => setCity(e.target.value)} className="select select-bordered select-sm" aria-label="縣市">
            <option value="all">全台縣市</option>
            {TAIWAN_CITIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <Link to="/stats-reports" className="btn btn-sm btn-outline whitespace-nowrap">
            查看本站通報統計
          </Link>
        </div>
      </div>

      <ErrorAlert message={animals.error} onRetry={() => animals.reload(true)} />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        <Kpi label="統計總筆數" value={fmt(s?.total)} />
        <Kpi label="適合／開放認養" value={fmt(s?.open)} tone="text-secondary" />
        <Kpi label="平均入所天數" value={s ? `${s.avgDays.toLocaleString('zh-TW')} 天` : '—'} tone="text-primary" />
        <Kpi label="涵蓋縣市數" value={fmt(s?.cities)} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <ChartCard title="動物種類分布" type="doughnut" data={s?.type} />
        <ChartCard title="動物性別分布" type="doughnut" data={s?.sex} />
        <ChartCard title="各縣市收容數量（前 12 名）" height="h-80" type="bar" data={s?.city} />
        <ChartCard title="常見品種／物種分布（前 10 名）" height="h-80" type="bar" data={s?.breed} />
        <ChartCard title="入所天數區間分布" type="bar" data={s?.days} />
        <ChartCard title="每月入所數量趨勢（近 12 個月）" type="line" data={s?.monthly} />
      </div>
    </main>
  );
}
