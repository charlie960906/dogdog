import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import { AnimalPhoto, EmptyState, ErrorAlert, FavoriteButton, Pagination } from '../components/ui.jsx';
import { TAIWAN_CITIES } from '../lib/config.js';
import { fetchOpenAdoptAnimals } from '../lib/data.js';
import { govPetSnapshot } from '../lib/favorites.js';
import { useAsync } from '../hooks/useAsync.js';
import { useDocumentTitle } from '../hooks/useTheme.js';

const PAGE_SIZE = 24;
const DEFAULT_FILTERS = { type: 'all', sex: 'all', city: 'all', shelter: 'all', sort: 'newest', keyword: '' };

function FilterSelect({ id, label, value, onChange, children }) {
  return (
    <div>
      <label htmlFor={id} className="block text-xs font-medium text-base-content/70 mb-1">
        {label}
      </label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className="select select-bordered select-sm w-full">
        {children}
      </select>
    </div>
  );
}

function PetCard({ pet }) {
  const detailUrl = `/pet?source=gov&id=${encodeURIComponent(pet.acceptNum)}`;
  const shelterUrl = `/shelter?name=${encodeURIComponent(pet.shelterName)}`;
  return (
    <article className="surface-card surface-card-hover overflow-hidden flex flex-col relative">
      <Link to={detailUrl} className="block bg-base-200 overflow-hidden">
        <AnimalPhoto photoUrl={pet.photoUrl} animalType={pet.animalType} alt={`${pet.breed} ${pet.color}`} className="w-full h-52 object-cover" />
      </Link>
      <FavoriteButton snapshot={govPetSnapshot(pet)} />
      <div className="p-4 flex-1 flex flex-col">
        <div className="text-xs text-base-content/65 flex items-center gap-1.5 mb-1.5">
          <span className="font-semibold text-secondary">{pet.animalType}</span>
          <span aria-hidden="true">·</span>
          <span>{pet.sex}</span>
          <span aria-hidden="true">·</span>
          <span>{pet.color}</span>
        </div>
        <h2 className="font-display text-base font-bold text-base-content line-clamp-1">
          <Link to={detailUrl} className="hover:text-primary transition-colors">
            {pet.breed}
          </Link>
        </h2>
        <p className="text-xs text-base-content/70 mt-1 line-clamp-1">
          {pet.hasOfficialShelterName ? (
            <Link to={shelterUrl} className="hover:underline">
              {pet.shelterName}
            </Link>
          ) : (
            <span>{pet.shelterName}</span>
          )}
        </p>
        <div className="mt-auto pt-3 border-t border-base-content/10 flex items-center justify-between gap-2 text-xs text-base-content/65">
          <span className="tabular-nums">{pet.daysInShelter !== null ? `已入所 ${pet.daysInShelter} 天` : pet.intakeDate || ''}</span>
          <Link to={detailUrl} className="text-primary font-semibold whitespace-nowrap hover:underline">
            查看檔案 →
          </Link>
        </div>
      </div>
    </article>
  );
}

export default function Adopt() {
  useDocumentTitle('政府待領養動物 — 浪浪回家 Stray Home');
  const [params] = useSearchParams();
  const [filters, setFilters] = useState(() => ({
    ...DEFAULT_FILTERS,
    type: params.get('type') || 'all',
    city: params.get('city') || 'all',
    shelter: params.get('shelter') || 'all',
  }));
  const [page, setPage] = useState(1);
  const animals = useAsync(({ forceRefresh }) => fetchOpenAdoptAnimals({ forceRefresh }));

  const set = (key) => (value) => {
    setFilters((f) => ({ ...f, [key]: value }));
    setPage(1);
  };

  const shelterOptions = useMemo(
    () => Array.from(new Set((animals.data || []).map((a) => a.shelterName).filter(Boolean))).sort((a, b) => a.localeCompare(b, 'zh-Hant')),
    [animals.data]
  );

  const filtered = useMemo(() => {
    const { type, sex, city, shelter, sort } = filters;
    const keyword = filters.keyword.trim().toLowerCase();
    const list = (animals.data || []).filter((a) => {
      if (type !== 'all') {
        if (type === '其他') {
          if (a.animalType === '犬' || a.animalType === '貓') return false;
        } else if (a.animalType !== type) return false;
      }
      if (sex !== 'all' && a.sex !== sex) return false;
      if (city !== 'all' && a.city !== city) return false;
      if (shelter !== 'all' && a.shelterName !== shelter) return false;
      if (keyword) {
        const hay = `${a.acceptNum} ${a.breed} ${a.color} ${a.shelterName} ${a.district} ${a.description}`.toLowerCase();
        if (!hay.includes(keyword)) return false;
      }
      return true;
    });
    if (sort === 'longest') {
      list.sort((a, b) => (b.daysInShelter ?? -1) - (a.daysInShelter ?? -1));
    } else {
      const ts = (d) => Date.parse((d || '').replace(/\//g, '-')) || 0;
      list.sort((a, b) => ts(b.intakeDate) - ts(a.intakeDate));
    }
    return list;
  }, [animals.data, filters]);

  const total = filtered.length;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const current = Math.min(Math.max(1, page), totalPages);
  const slice = filtered.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE);

  return (
    <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-6">
        <div>
          <h1 className="font-display text-3xl font-bold">政府待領養動物</h1>
          <p className="text-sm text-base-content/75 mt-1">僅顯示全國收容公告中「適合／開放認養」的動物。認養須親臨公立收容所現場辦理，本平台不提供線上認養申請表。</p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <Link to="/adopt-guide" className="btn btn-sm btn-outline whitespace-nowrap">
            領養小幫手
          </Link>
          <button type="button" onClick={() => animals.reload(true)} className="btn btn-sm btn-ghost whitespace-nowrap">
            <Icon name="refresh-cw" className="w-4 h-4" />
            <span>重新整理</span>
          </button>
        </div>
      </div>

      <div className="surface-card p-4 sm:p-5 mb-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
          <FilterSelect id="adopt-type" label="動物類別" value={filters.type} onChange={set('type')}>
            <option value="all">全部類別</option>
            <option value="犬">犬</option>
            <option value="貓">貓</option>
            <option value="其他">其他</option>
          </FilterSelect>
          <FilterSelect id="adopt-sex" label="性別" value={filters.sex} onChange={set('sex')}>
            <option value="all">不限性別</option>
            <option value="公">公</option>
            <option value="母">母</option>
          </FilterSelect>
          <FilterSelect id="adopt-city" label="縣市" value={filters.city} onChange={set('city')}>
            <option value="all">全台縣市</option>
            {TAIWAN_CITIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </FilterSelect>
          <FilterSelect id="adopt-shelter" label="收容所" value={filters.shelter} onChange={set('shelter')}>
            <option value="all">全部收容所</option>
            {shelterOptions.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </FilterSelect>
          <FilterSelect id="adopt-sort" label="排序方式" value={filters.sort} onChange={set('sort')}>
            <option value="newest">最新入所優先</option>
            <option value="longest">等待最久優先</option>
          </FilterSelect>
          <div>
            <label htmlFor="adopt-keyword" className="block text-xs font-medium text-base-content/70 mb-1">
              關鍵字
            </label>
            <input
              id="adopt-keyword"
              type="search"
              value={filters.keyword}
              onChange={(e) => set('keyword')(e.target.value)}
              placeholder="品種、毛色、編號..."
              className="input input-bordered input-sm w-full"
            />
          </div>
        </div>
        <div className="flex items-center justify-between gap-4 mt-3 pt-3 border-t border-base-content/10 text-xs text-base-content/65">
          <span className="tabular-nums">
            {animals.loading ? '載入中...' : `符合條件共 ${total.toLocaleString('zh-TW')} 隻開放認養動物（第 ${current} / ${totalPages} 頁）`}
          </span>
          <button
            type="button"
            onClick={() => {
              setFilters(DEFAULT_FILTERS);
              setPage(1);
            }}
            className="btn btn-xs btn-ghost"
          >
            重設條件
          </button>
        </div>
      </div>

      <ErrorAlert message={animals.error} onRetry={() => animals.reload(true)} />

      {animals.loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="surface-card overflow-hidden" aria-hidden="true">
              <div className="skeleton-block w-full h-52 rounded-none"></div>
              <div className="p-5 space-y-3">
                <div className="skeleton-block h-3 w-1/3"></div>
                <div className="skeleton-block h-5 w-2/3"></div>
                <div className="skeleton-block h-3 w-full"></div>
              </div>
            </div>
          ))}
        </div>
      ) : animals.error ? null : slice.length === 0 ? (
        <EmptyState title="查無符合條件的待領養動物" description="請試著更換縣市、收容所或關鍵字搜尋條件。" />
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
            {slice.map((pet) => (
              <PetCard key={pet.acceptNum} pet={pet} />
            ))}
          </div>
          <Pagination
            page={current}
            totalPages={totalPages}
            onChange={(p) => {
              setPage(p);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
          />
        </>
      )}
    </main>
  );
}
