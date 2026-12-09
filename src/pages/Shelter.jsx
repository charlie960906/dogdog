import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import MiniMap from '../components/MiniMap.jsx';
import Weather from '../components/Weather.jsx';
import { AnimalPhoto, EmptyState, ErrorAlert, FavoriteButton } from '../components/ui.jsx';
import { fetchOpenAdoptAnimals, fetchShelters } from '../lib/data.js';
import { govPetSnapshot } from '../lib/favorites.js';
import { getGoogleMapsNavUrl } from '../lib/theme.js';
import { useAsync } from '../hooks/useAsync.js';
import { useDocumentTitle } from '../hooks/useTheme.js';

async function loadShelter(idParam, nameParam) {
  const [shelters, openPets] = await Promise.all([fetchShelters(), fetchOpenAdoptAnimals()]);
  let shelter = idParam ? shelters.find((s) => s.id === idParam) : null;
  if (!shelter && nameParam) {
    shelter = shelters.find((s) => s.shelterName === nameParam) || shelters.find((s) => nameParam.includes(s.shelterName) || s.shelterName.includes(nameParam));
  }
  if (!shelter) return { shelter: null, pets: [] };
  const pets = openPets.filter((p) => p.shelterName === shelter.shelterName || p.shelterName.includes(shelter.shelterName));
  return { shelter, pets };
}

function Row({ label, children, className = '' }) {
  return (
    <div className="py-3 grid grid-cols-3 gap-3">
      <dt className="text-base-content/65">{label}</dt>
      <dd className={`col-span-2 ${className}`}>{children}</dd>
    </div>
  );
}

function Profile({ shelter }) {
  useDocumentTitle(`${shelter.shelterName} — 浪浪回家 Stray Home`);
  const navUrl = getGoogleMapsNavUrl(shelter.lon, shelter.lat, `${shelter.shelterName} ${shelter.address}`);
  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
      <div className="lg:col-span-6 surface-card p-6 flex flex-col justify-between">
        <div>
          <p className="text-xs font-semibold text-secondary mb-2">{shelter.city || '台灣公立收容所'}</p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold">{shelter.shelterName}</h1>
          <dl className="mt-6 divide-y divide-base-content/10 text-sm">
            <Row label="地址" className="font-medium">
              {shelter.address || '未提供'}
            </Row>
            <Row label="聯絡電話" className="font-medium tabular-nums">
              {shelter.phone || '未提供'}
            </Row>
            <Row label="開放時間" className="leading-relaxed">
              {shelter.openTime || '請電話洽詢收容所'}
            </Row>
            <Row label="經緯度" className="tabular-nums text-xs text-base-content/70">
              {shelter.lon && shelter.lat ? `${shelter.lat.toFixed(5)}, ${shelter.lon.toFixed(5)}` : '尚未提供座標'}
            </Row>
          </dl>
          <div className="mt-4 pt-4 border-t border-base-content/10">
            <Weather lat={shelter.lat} lon={shelter.lon} placeLabel={shelter.address} />
          </div>
        </div>
        <div className="mt-6 pt-4 border-t border-base-content/10 flex flex-wrap gap-3">
          <a href={navUrl} target="_blank" rel="noopener noreferrer" className="btn btn-primary whitespace-nowrap">
            <Icon name="navigation" className="w-4 h-4" />
            <span>開啟 Google Maps 導航</span>
          </a>
          {shelter.url && (
            <a href={shelter.url} target="_blank" rel="noopener noreferrer" className="btn btn-outline whitespace-nowrap">
              官方網站
            </a>
          )}
        </div>
      </div>
      <div className="lg:col-span-6">
        {shelter.lon && shelter.lat ? (
          <MiniMap
            lon={shelter.lon}
            lat={shelter.lat}
            color="#1F5E3B"
            label={shelter.shelterName}
            className="w-full h-80 lg:h-full min-h-[320px] rounded-2xl overflow-hidden border border-base-content/15"
          />
        ) : (
          <div className="surface-card h-80 flex items-center justify-center p-6 text-sm text-base-content/65">此收容所暫無有效座標，不建立地圖標記，請使用地址搜尋導航。</div>
        )}
      </div>
    </div>
  );
}

function PetCard({ pet }) {
  const detailUrl = `/pet?source=gov&id=${encodeURIComponent(pet.acceptNum)}`;
  return (
    <article className="surface-card surface-card-hover overflow-hidden flex flex-col relative">
      <Link to={detailUrl} className="block bg-base-200 overflow-hidden">
        <AnimalPhoto photoUrl={pet.photoUrl} animalType={pet.animalType} alt={pet.breed} className="w-full h-52 object-cover" />
      </Link>
      <FavoriteButton snapshot={govPetSnapshot(pet)} />
      <div className="p-4 flex-1 flex flex-col">
        <div className="text-xs text-base-content/65 mb-1">
          <span className="font-semibold text-secondary">{pet.animalType}</span> · {pet.sex} · {pet.color}
        </div>
        <h3 className="font-display text-base font-bold line-clamp-1">{pet.breed}</h3>
        <p className="text-xs text-base-content/60 tabular-nums mt-1">{pet.acceptNum}</p>
        <div className="mt-auto pt-3 border-t border-base-content/10 flex items-center justify-between text-xs">
          <span className="tabular-nums text-base-content/65">{pet.daysInShelter !== null ? `已入所 ${pet.daysInShelter} 天` : ''}</span>
          <Link to={detailUrl} className="text-primary font-semibold hover:underline">
            查看檔案 →
          </Link>
        </div>
      </div>
    </article>
  );
}

const SKELETON_PROFILE = (
  <div className="grid grid-cols-1 lg:grid-cols-12 gap-8" aria-hidden="true">
    <div className="lg:col-span-6 surface-card p-6 space-y-4">
      <div className="skeleton-block h-3 w-1/4"></div>
      <div className="skeleton-block h-8 w-2/3"></div>
      <div className="skeleton-block h-4 w-full"></div>
      <div className="skeleton-block h-4 w-5/6"></div>
      <div className="skeleton-block h-4 w-3/4"></div>
    </div>
    <div className="lg:col-span-6 skeleton-block h-80 rounded-2xl"></div>
  </div>
);

export default function Shelter() {
  const [params] = useSearchParams();
  const id = params.get('id');
  const name = params.get('name');
  const result = useAsync(() => loadShelter(id, name), [id, name]);
  const [typeFilter, setTypeFilter] = useState('all');
  const shelter = result.data?.shelter;
  // 讀取中或找不到時先顯示通用標題；找到後由詳細內容元件改成收容所名稱
  useDocumentTitle(shelter ? null : '收容所資訊 — 浪浪回家 Stray Home');
  const pets = (result.data?.pets || []).filter((p) => typeFilter === 'all' || p.animalType === typeFilter);
  const notFound = result.data && !shelter;

  return (
    <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="mb-6">
        <Link to="/shelters" className="text-sm text-base-content/70 hover:text-primary inline-flex items-center gap-1">
          <Icon name="arrow-left" className="w-4 h-4" />
          <span>返回收容所列表</span>
        </Link>
      </div>

      <ErrorAlert message={result.error} onRetry={() => result.reload()} />
      {notFound && <EmptyState title="找不到指定的收容所資料" description="請從全台公立收容所列表選擇欲查看的動物之家。" ctaHref="/shelters" ctaLabel="返回收容所列表" />}
      {result.loading ? SKELETON_PROFILE : shelter ? <Profile shelter={shelter} /> : null}

      <section className="mt-12 pt-8 border-t border-base-content/10">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
          <div>
            <h2 className="font-display text-2xl font-bold">本所目前開放認養動物</h2>
            <p className="text-sm text-base-content/70 mt-1 tabular-nums">
              {result.loading ? '載入中...' : shelter ? `目前共 ${pets.length.toLocaleString('zh-TW')} 隻符合條件之開放認養動物（認養須現場親洽收容所辦理）` : ''}
            </p>
          </div>
          <div className="join border border-base-content/15 rounded-xl bg-base-200 p-1">
            {[
              ['all', '全部'],
              ['犬', '犬'],
              ['貓', '貓'],
            ].map(([value, label]) => (
              <button key={value} type="button" onClick={() => setTypeFilter(value)} className={`btn btn-xs join-item ${typeFilter === value ? 'btn-primary' : 'btn-ghost'}`}>
                {label}
              </button>
            ))}
          </div>
        </div>

        {result.loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
            {Array.from({ length: 4 }).map((_, i) => (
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
        ) : !shelter ? null : pets.length === 0 ? (
          <EmptyState title="此分類目前尚無開放認養動物" description="您可以切換上方犬/貓分類，或瀏覽全台待領養動物總覽。" ctaHref="/adopt" ctaLabel="瀏覽全台待領養" />
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
            {pets.map((pet) => (
              <PetCard key={pet.acceptNum} pet={pet} />
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
