import { Link, useSearchParams } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import MiniMap from '../components/MiniMap.jsx';
import { Golden72Panel } from '../components/Golden72.jsx';
import { AnimalPhoto, EmptyState, ErrorAlert, FavoriteButton } from '../components/ui.jsx';
import { fetchFoundReports, fetchGovernmentAnimals, fetchLostReports, fetchShelters } from '../lib/data.js';
import { govPetSnapshot, reportSnapshot } from '../lib/favorites.js';
import { getGoogleMapsNavUrl, getReportNavUrl, shareLink } from '../lib/theme.js';
import { useAsync } from '../hooks/useAsync.js';
import { useDocumentTitle } from '../hooks/useTheme.js';

async function loadPet(source, id) {
  if (!id) return { kind: 'missing' };
  if (source === 'found' || source === 'lost') {
    const list = source === 'found' ? await fetchFoundReports() : await fetchLostReports();
    const pet = list.find((p) => p.id === id);
    return pet ? { kind: 'community', pet } : { kind: 'notfound', source };
  }
  const [govList, shelters] = await Promise.all([fetchGovernmentAnimals(), fetchShelters()]);
  const pet = govList.find((p) => p.acceptNum === id || p.id === id);
  if (!pet) return { kind: 'notfound', source: 'gov' };
  const matchedShelter =
    shelters.find((s) => s.shelterName === pet.shelterName) ||
    shelters.find((s) => pet.hasOfficialShelterName && (pet.shelterName.includes(s.shelterName) || s.shelterName.includes(pet.shelterName))) ||
    null;
  return { kind: 'gov', pet, matchedShelter };
}

// 聯絡方式：Email 與電話做成可點的連結，其他（例如 LINE ID）顯示文字
function Contact({ contact }) {
  const text = String(contact || '').trim();
  if (!text) return <span className="text-base-content/60 font-normal">未提供聯絡方式</span>;
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text)) {
    return (
      <a href={`mailto:${text}`} className="link link-primary">
        {text}
      </a>
    );
  }
  const digits = text.replace(/[\s()-]/g, '');
  if (/^\+?\d{8,15}$/.test(digits)) {
    return (
      <a href={`tel:${digits}`} className="link link-primary tabular-nums">
        {text}
      </a>
    );
  }
  return text;
}

function Row({ label, children, className = '' }) {
  return (
    <div className="py-3 grid grid-cols-3 gap-3">
      <dt className="text-base-content/65">{label}</dt>
      <dd className={`col-span-2 ${className}`}>{children}</dd>
    </div>
  );
}

function GovPet({ pet, matchedShelter }) {
  useDocumentTitle(`${pet.breed} (${pet.acceptNum}) — 浪浪回家 Stray Home`);
  const shelterUrl = `/shelter?name=${encodeURIComponent(pet.shelterName)}`;
  const lon = matchedShelter?.lon ?? null;
  const lat = matchedShelter?.lat ?? null;
  const navUrl = getGoogleMapsNavUrl(lon, lat, `${pet.shelterName} ${pet.shelterAddress}`);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
      <div className="lg:col-span-5 space-y-5">
        <div className="surface-card overflow-hidden bg-base-200">
          <AnimalPhoto photoUrl={pet.photoUrl} animalType={pet.animalType} alt={`${pet.breed} ${pet.color}`} className="w-full h-80 sm:h-96 object-cover" />
        </div>
        {lon && lat ? (
          <div className="surface-card p-4">
            <h2 className="text-sm font-semibold mb-2">收容所位置地圖</h2>
            <MiniMap lon={lon} lat={lat} color="#1F5E3B" label={pet.shelterName} />
          </div>
        ) : null}
      </div>

      <div className="lg:col-span-7 surface-card p-6 sm:p-8 space-y-6">
        <div>
          <div className="text-xs text-base-content/65 flex flex-wrap items-center gap-2 mb-2">
            <span className="font-semibold text-secondary">{pet.sourceLabel}</span>
            <span aria-hidden="true">·</span>
            <span>{pet.adoptStatus}</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">{pet.acceptNum}</span>
          </div>
          <h1 className="font-display text-3xl font-bold">
            {pet.breed}（{pet.animalType}）
          </h1>
        </div>

        <dl className="divide-y divide-base-content/10 text-sm">
          <Row label="性別 / 毛色" className="font-medium">
            {pet.sex} · {pet.color}
          </Row>
          <Row label="是否絕育">{pet.neutered}</Row>
          <Row label="入所日期 / 天數" className="tabular-nums">
            {pet.intakeDate || '未詳'} {pet.daysInShelter !== null ? `（已入所 ${pet.daysInShelter} 天）` : ''}
          </Row>
          <Row label="進所原因 / 來源地">
            {pet.intakeReason} {pet.captureAddress ? `· ${pet.captureAddress}` : ''}
          </Row>
          <Row label="公告收容所">
            {pet.hasOfficialShelterName ? (
              <Link to={shelterUrl} className="font-semibold text-primary hover:underline">
                {pet.shelterName}
              </Link>
            ) : (
              <span className="font-semibold">{pet.shelterName}</span>
            )}
            <p className="text-xs text-base-content/70 mt-0.5">{pet.shelterAddress || '未提供地址'}</p>
            <p className="text-xs text-base-content/70 tabular-nums mt-0.5">電話：{pet.shelterPhone || '請見收容所資訊'}</p>
          </Row>
          {pet.description && (
            <Row label="備註描述" className="leading-relaxed">
              {pet.description}
            </Row>
          )}
        </dl>

        <div className="p-4 rounded-xl bg-base-200 text-sm text-base-content/80 leading-relaxed">
          <p className="font-semibold text-base-content mb-1">認養須知</p>
          <p>本平台不提供線上認養申請表。若想認養這隻毛孩，請攜帶身分證件親臨「{pet.shelterName}」現場互動評估並辦理領養手續。</p>
        </div>

        <div className="flex flex-wrap gap-3 pt-2">
          <a href={navUrl} target="_blank" rel="noopener noreferrer" className="btn btn-primary whitespace-nowrap">
            <Icon name="navigation" className="w-4 h-4" />
            <span>導航前往收容所</span>
          </a>
          <FavoriteButton snapshot={govPetSnapshot(pet)} variant="button" />
          {matchedShelter ? (
            <Link to={`/shelter?id=${encodeURIComponent(matchedShelter.id)}`} className="btn btn-outline whitespace-nowrap">
              查看該收容所詳情
            </Link>
          ) : pet.hasOfficialShelterName ? (
            <Link to={shelterUrl} className="btn btn-outline whitespace-nowrap">
              查看該收容所詳情
            </Link>
          ) : null}
          {pet.detailUrl && (
            <a href={pet.detailUrl} target="_blank" rel="noopener noreferrer" className="btn btn-ghost whitespace-nowrap">
              農業部原始公告 ↗
            </a>
          )}
        </div>
      </div>
    </div>
  );
}

function CommunityPet({ item }) {
  useDocumentTitle(`${item.name} — 浪浪回家 Stray Home`);
  const hasCoords = item.lon !== null && item.lat !== null;
  const isLost = item.source === 'lost';
  const coordsNote =
    item.coordsSource === 'gps'
      ? '地圖位置為通報附帶的經緯度座標。'
      : item.coordsSource === 'city'
        ? '通報沒有經緯度，也查不到確切地點，地圖標示為縣市的大概位置。'
        : '通報沒有經緯度，地圖位置依「縣市＋地點」自動查詢，僅供參考。';

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
      <div className="lg:col-span-5 space-y-5">
        <div className="surface-card overflow-hidden bg-base-200">
          <AnimalPhoto photoUrl={item.photoUrl} animalType={item.animalType} alt={item.name} className="w-full h-80 sm:h-96 object-cover" />
        </div>
        {hasCoords ? (
          <div className="surface-card p-4">
            <h2 className="text-sm font-semibold mb-2">通報位置地圖</h2>
            <MiniMap lon={item.lon} lat={item.lat} color={isLost ? '#C87D28' : '#D96B27'} label={item.name} />
            <p className="text-xs text-base-content/60 mt-2">{coordsNote}</p>
          </div>
        ) : (
          <div className="surface-card p-4 text-xs text-base-content/65">通報沒有經緯度，也無法依縣市與地點查到位置，因此不建立地圖標記。</div>
        )}
      </div>

      <div className="lg:col-span-7 surface-card p-6 sm:p-8 space-y-6">
        <div>
          <div className="text-xs text-base-content/65 flex items-center gap-2 mb-2">
            <span className="font-semibold text-primary">{item.sourceLabel}</span>
            <span aria-hidden="true">·</span>
            <span>{item.animalType}</span>
            <span aria-hidden="true">·</span>
            <span>{item.city || '未填縣市'}</span>
          </div>
          <h1 className="font-display text-3xl font-bold">{item.name}</h1>
        </div>

        {isLost && <Golden72Panel item={item} />}

        <dl className="divide-y divide-base-content/10 text-sm">
          <Row label={isLost ? '走失日期' : '發現日期'} className="tabular-nums">
            {item.date || '未提供'}
          </Row>
          <Row label="縣市與地點" className="font-medium">
            {item.city} {item.location}
          </Row>
          <Row label="外觀特徵" className="leading-relaxed">
            {item.features || '未提供特徵描述'}
          </Row>
          {item.machineTranslated && (
            <Row label="英文原文" className="text-xs text-base-content/70 leading-relaxed space-y-1">
              <p className="font-medium">以上內容由英文自動翻譯，原文如下：</p>
              {Object.values(item.original || {}).map((v, i) => (
                <p key={i} lang="en">
                  {v}
                </p>
              ))}
            </Row>
          )}
          <Row label="聯絡方式" className="font-medium break-all">
            <Contact contact={item.contact} />
          </Row>
        </dl>

        <div className="flex flex-wrap gap-3 pt-2">
          <a href={getReportNavUrl(item)} target="_blank" rel="noopener noreferrer" className="btn btn-primary whitespace-nowrap">
            <Icon name="navigation" className="w-4 h-4" />
            <span>Google Maps 檢視地點</span>
          </a>
          {isLost && (
            <Link to={`/poster?id=${encodeURIComponent(item.id)}`} className="btn btn-accent whitespace-nowrap">
              <Icon name="qr-code" className="w-4 h-4" />
              <span>製作協尋海報</span>
            </Link>
          )}
          <FavoriteButton snapshot={reportSnapshot(item)} variant="button" />
          <Link to={isLost ? '/report-found' : '/report-lost'} className="btn btn-outline whitespace-nowrap">
            {isLost ? '我看到了這隻毛孩（通報發現）' : '這是我走失的毛孩（刊登協尋）'}
          </Link>
        </div>
      </div>
    </div>
  );
}

function shareTextOf(result) {
  if (result?.kind === 'gov') {
    const { pet } = result;
    return `${pet.breed}（${pet.animalType}）正在${pet.shelterName}等待一個家`;
  }
  if (result?.kind === 'community') {
    const item = result.pet;
    return item.source === 'lost' ? `幫忙協尋！${item.name} 在 ${item.city} ${item.location} 走失` : `${item.city} ${item.location} 有一隻${item.animalType}需要幫忙`;
  }
  return '';
}

export default function Pet() {
  const [params] = useSearchParams();
  const source = params.get('source') || 'gov';
  const id = params.get('id') || '';
  const result = useAsync(() => loadPet(source, id), [source, id]);
  const r = result.data;
  // 讀取中或找不到時先顯示通用標題；找到後由詳細內容元件改成毛孩名字
  useDocumentTitle(r?.pet || r?.item ? null : '毛孩詳細資料 — 浪浪回家 Stray Home');
  const backHref = source === 'gov' ? '/adopt' : '/';

  let body;
  if (result.loading) {
    body = (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8" aria-hidden="true">
        <div className="lg:col-span-5 skeleton-block h-80 sm:h-96 rounded-2xl"></div>
        <div className="lg:col-span-7 surface-card p-6 sm:p-8 space-y-4">
          <div className="skeleton-block h-3 w-1/3"></div>
          <div className="skeleton-block h-9 w-1/2"></div>
          <div className="skeleton-block h-4 w-full"></div>
          <div className="skeleton-block h-4 w-5/6"></div>
          <div className="skeleton-block h-4 w-4/6"></div>
          <div className="skeleton-block h-10 w-1/3 mt-6"></div>
        </div>
      </div>
    );
  } else if (result.error) {
    body = <ErrorAlert message={result.error} onRetry={() => result.reload()} />;
  } else if (r.kind === 'missing') {
    body = <EmptyState title="缺少動物識別編號" description="請從首頁或待領養頁面點選任一動物卡片進入查看詳細資料。" ctaHref="/adopt" ctaLabel="前往待領養名單" />;
  } else if (r.kind === 'notfound') {
    body =
      r.source === 'gov' ? (
        <EmptyState title="找不到此收容動物檔案" description="該編號可能已更新或結案。" ctaHref="/adopt" ctaLabel="瀏覽目前開放認養" />
      ) : (
        <EmptyState title={r.source === 'found' ? '找不到此筆發現通報' : '找不到此筆走失協尋'} description="可能尚未同步或已移除。" ctaHref="/" ctaLabel="返回首頁" />
      );
  } else if (r.kind === 'gov') {
    body = <GovPet pet={r.pet} matchedShelter={r.matchedShelter} />;
  } else {
    body = <CommunityPet item={r.pet} />;
  }

  return (
    <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="mb-6 flex items-center justify-between gap-4">
        <Link to={backHref} className="text-sm text-base-content/70 hover:text-primary inline-flex items-center gap-1">
          <Icon name="arrow-left" className="w-4 h-4" />
          <span>返回動物清單</span>
        </Link>
        <button type="button" onClick={() => shareLink({ title: document.title, text: shareTextOf(r) })} className="btn btn-sm btn-outline whitespace-nowrap">
          <Icon name="share-2" className="w-4 h-4" />
          <span>分享</span>
        </button>
      </div>
      {body}
    </main>
  );
}
