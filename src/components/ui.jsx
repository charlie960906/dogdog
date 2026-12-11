// 共用的小元件：照片、錯誤訊息、空狀態、骨架卡片、收藏按鈕、通報卡片
import { useState } from 'react';
import { Link } from 'react-router-dom';
import Icon from './Icon.jsx';
import { Golden72Badge } from './Golden72.jsx';
import { favoriteKey, toggleFavorite } from '../lib/favorites.js';
import { showToast } from '../lib/theme.js';
import { t } from '../lib/i18n.js';
import { useFavorites } from '../hooks/useFavorites.js';

function AnimalFallback({ animalType, className, label }) {
  return (
    <div className={`${className} bg-base-200 flex flex-col items-center justify-center gap-2 text-base-content/50 px-4 text-center`}>
      <Icon name={animalType === '貓' ? 'cat' : 'dog'} className="w-10 h-10 text-primary/70" />
      <span className="text-xs font-medium">{label}</span>
    </div>
  );
}

export function AnimalPhoto({ photoUrl, animalType, alt, className = 'w-full h-52 object-cover' }) {
  const [broken, setBroken] = useState(false);
  if (!photoUrl) {
    const label = animalType === '貓' ? '貓咪暫無實拍照片' : animalType === '犬' ? '犬隻暫無實拍照片' : '動物暫無實拍照片';
    return <AnimalFallback animalType={animalType} className={className} label={label} />;
  }
  return (
    <div className={`relative ${className} bg-base-200 overflow-hidden`}>
      {broken ? (
        <div className="flex w-full h-full flex-col items-center justify-center gap-2 text-base-content/50 px-4 text-center">
          <Icon name={animalType === '貓' ? 'cat' : 'dog'} className="w-10 h-10 text-primary/70" />
          <span className="text-xs font-medium">照片暫時無法顯示</span>
        </div>
      ) : (
        <img
          src={photoUrl}
          alt={alt || '流浪動物照片'}
          referrerPolicy="no-referrer"
          loading="lazy"
          className="w-full h-full object-cover"
          onError={() => setBroken(true)}
        />
      )}
    </div>
  );
}

export function ErrorAlert({ message, onRetry, title = '資料連線失敗' }) {
  if (!message) return null;
  return (
    <div role="alert" className="alert alert-error rounded-xl shadow-sm my-4">
      <Icon name="alert-circle" className="w-5 h-5 shrink-0" />
      <div className="flex-1 text-sm">
        <p className="font-semibold">{title}</p>
        <p className="opacity-90">{message}</p>
      </div>
      {onRetry && (
        <button type="button" onClick={onRetry} className="btn btn-sm btn-outline whitespace-nowrap shrink-0">
          重新載入
        </button>
      )}
    </div>
  );
}

export function EmptyState({ title, description, ctaHref, ctaLabel }) {
  return (
    <div className="surface-card p-10 text-center max-w-xl mx-auto my-6">
      <div className="w-12 h-12 rounded-full bg-base-200 flex items-center justify-center mx-auto mb-3 text-primary">
        <Icon name="paw-print" className="w-6 h-6" />
      </div>
      <h3 className="text-lg font-semibold mb-2">{title}</h3>
      <p className="text-sm text-base-content/70 leading-relaxed">{description}</p>
      {ctaHref && ctaLabel && (
        <Link to={ctaHref} className="btn btn-primary btn-sm mt-4 whitespace-nowrap">
          {ctaLabel}
        </Link>
      )}
    </div>
  );
}

export function SkeletonCards({ count = 6, photo = true }) {
  return Array.from({ length: count }).map((_, i) => (
    <div key={i} className="surface-card overflow-hidden" aria-hidden="true">
      {photo && <div className="skeleton-block w-full h-52 rounded-none"></div>}
      <div className="p-5 space-y-3">
        <div className="skeleton-block h-3 w-1/3"></div>
        <div className="skeleton-block h-5 w-2/3"></div>
        <div className="skeleton-block h-3 w-full"></div>
        <div className="skeleton-block h-3 w-4/5"></div>
      </div>
    </div>
  ));
}

// variant: 'overlay'（卡片右上角圓形按鈕）或 'button'（詳細頁一般按鈕）
export function FavoriteButton({ snapshot, variant = 'overlay' }) {
  const favorites = useFavorites();
  const key = favoriteKey(snapshot.source, snapshot.id);
  const active = favorites.some((f) => f.key === key);
  const label = active ? '取消收藏' : '加入收藏';
  const onClick = (e) => {
    e.preventDefault();
    e.stopPropagation();
    const nowActive = toggleFavorite(snapshot);
    showToast(t(nowActive ? '已加入我的收藏' : '已從收藏移除'), nowActive ? 'success' : 'info');
  };
  if (variant === 'button') {
    return (
      <button type="button" onClick={onClick} aria-pressed={active} aria-label={label} title={label} className="fav-btn btn btn-outline whitespace-nowrap">
        <Icon name="heart" className="w-4 h-4" />
        <span>{active ? '已收藏' : '收藏'}</span>
      </button>
    );
  }
  return (
    <button type="button" onClick={onClick} aria-pressed={active} aria-label={label} title={label} className="fav-btn fav-btn-overlay">
      <Icon name="heart" className="w-4 h-4" />
    </button>
  );
}

// 本站通報 / 走失協尋卡片（首頁與全部通報頁共用）
export function ReportCard({ item }) {
  const detailUrl = `/pet?source=${encodeURIComponent(item.source)}&id=${encodeURIComponent(item.id)}`;
  const typeTone = item.source === 'lost' ? 'text-accent' : 'text-primary';
  return (
    <article className="surface-card surface-card-hover overflow-hidden flex flex-col relative">
      <Link to={detailUrl} className="block relative bg-base-200 overflow-hidden">
        <AnimalPhoto photoUrl={item.photoUrl} animalType={item.animalType} alt={item.name} className="w-full h-52 object-cover" />
        {item.source === 'lost' && (
          <div className="absolute left-3 bottom-3">
            <Golden72Badge item={item} />
          </div>
        )}
      </Link>
      <FavoriteButton
        snapshot={{
          source: item.source,
          id: item.id,
          name: item.name,
          animalType: item.animalType,
          photoUrl: item.photoUrl,
          subtitle: `${item.sourceLabel} · ${item.city || ''}`.trim(),
        }}
      />
      <div className="p-5 flex-1 flex flex-col">
        <div className="flex items-center gap-2 text-xs text-base-content/65 mb-2">
          <span className={`font-semibold ${typeTone}`}>{item.sourceLabel}</span>
          <span aria-hidden="true">·</span>
          <span>{item.animalType}</span>
          <span aria-hidden="true">·</span>
          <span>{item.city || '未填縣市'}</span>
          {item.machineTranslated && (
            <span className="ml-auto badge badge-ghost badge-sm whitespace-nowrap" title="由英文自動翻譯">
              自動翻譯
            </span>
          )}
        </div>
        <h3 className="font-display text-lg font-bold text-base-content line-clamp-1">{item.name}</h3>
        <p className="text-sm text-base-content/75 mt-2 line-clamp-2 flex-1">{item.features || item.location || '尚未填寫詳細特徵'}</p>
        <div className="mt-4 pt-3 border-t border-base-content/10 flex items-center justify-between gap-3 text-xs text-base-content/65">
          <span className="truncate">
            {item.location || '地點未詳'} · {item.date || '日期未詳'}
          </span>
          <Link to={detailUrl} className="text-primary font-semibold whitespace-nowrap shrink-0 hover:underline">
            查看詳情 →
          </Link>
        </div>
      </div>
    </article>
  );
}

// 分頁按鈕（待領養、通報列表共用）
export function Pagination({ page, totalPages, onChange }) {
  if (totalPages <= 1) return null;
  const items = [];
  const windowStart = Math.max(1, page - 2);
  const windowEnd = Math.min(totalPages, page + 2);
  const btn = (p, label = p) => (
    <button key={`p${p}-${label}`} type="button" onClick={() => onChange(p)} className={`btn btn-sm tabular-nums ${p === page ? 'btn-primary' : 'btn-ghost'}`}>
      {label}
    </button>
  );
  items.push(
    <button key="prev" type="button" disabled={page === 1} onClick={() => onChange(page - 1)} className="btn btn-sm btn-outline">
      上一頁
    </button>
  );
  if (windowStart > 1) {
    items.push(btn(1));
    if (windowStart > 2) items.push(<span key="gap1" className="px-1 text-base-content/50">…</span>);
  }
  for (let p = windowStart; p <= windowEnd; p++) items.push(btn(p));
  if (windowEnd < totalPages) {
    if (windowEnd < totalPages - 1) items.push(<span key="gap2" className="px-1 text-base-content/50">…</span>);
    items.push(btn(totalPages));
  }
  items.push(
    <button key="next" type="button" disabled={page === totalPages} onClick={() => onChange(page + 1)} className="btn btn-sm btn-outline">
      下一頁
    </button>
  );
  return <div className="flex flex-wrap items-center justify-center gap-2 mt-10">{items}</div>;
}
