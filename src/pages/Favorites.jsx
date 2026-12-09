// 我的收藏頁：列出存在 localStorage 的收藏快照
import { Link } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import { AnimalPhoto, EmptyState } from '../components/ui.jsx';
import { clearFavorites, getFavoriteHref, removeFavorite } from '../lib/favorites.js';
import { t } from '../lib/i18n.js';
import { showToast } from '../lib/theme.js';
import { useFavorites } from '../hooks/useFavorites.js';
import { useDocumentTitle } from '../hooks/useTheme.js';

const SOURCE_LABELS = { gov: '政府待領養', lost: '走失協尋', found: '民眾通報發現' };

function formatAddedDate(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}`;
}

export default function Favorites() {
  useDocumentTitle('我的收藏 — 浪浪回家 Stray Home');
  const list = useFavorites();

  const share = () => {
    const lines = list.map((fav) => `・${fav.name}（${fav.subtitle}）\n  ${new URL(getFavoriteHref(fav), window.location.href)}`);
    const text = `${t('我在浪浪回家收藏的毛孩：')}\n${lines.join('\n')}`;
    if (navigator.share) {
      navigator.share({ title: t('我的收藏'), text }).catch(() => {});
      return;
    }
    navigator.clipboard
      .writeText(text)
      .then(() => showToast(t('已複製收藏清單，可以貼給家人朋友')))
      .catch(() => showToast(t('複製失敗，請稍後再試'), 'error'));
  };

  return (
    <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <nav className="text-xs text-base-content/60 mb-4">
        <Link to="/" className="hover:text-primary">
          首頁
        </Link>
        <span aria-hidden="true"> / </span>
        <span>我的收藏</span>
      </nav>

      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-6">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold">我的收藏</h1>
          <p className="text-sm text-base-content/70 mt-1">在動物卡片或詳細頁按愛心即可收藏。</p>
          <p className="text-sm text-base-content/70">收藏只存在這台裝置的瀏覽器。</p>
          <p className="text-xs text-base-content/60 mt-1 tabular-nums">共收藏 {list.length} 隻毛孩</p>
        </div>
        {list.length > 0 && (
          <div className="flex items-center gap-2 shrink-0">
            <button type="button" onClick={share} className="btn btn-sm btn-outline whitespace-nowrap">
              <Icon name="share-2" className="w-4 h-4" />
              <span>分享收藏清單</span>
            </button>
            <button
              type="button"
              onClick={() => {
                if (window.confirm(t('確定要清空所有收藏嗎？'))) clearFavorites();
              }}
              className="btn btn-sm btn-ghost text-error whitespace-nowrap"
            >
              <Icon name="trash-2" className="w-4 h-4" />
              <span>清空收藏</span>
            </button>
          </div>
        )}
      </div>

      {list.length === 0 ? (
        <EmptyState title="還沒有收藏任何毛孩" description="到待領養名單或通報列表，在喜歡的毛孩卡片右上角按愛心，就會出現在這裡。" ctaHref="/adopt" ctaLabel="瀏覽待領養動物" />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
          {list.map((fav) => {
            const href = getFavoriteHref(fav);
            return (
              <article key={fav.key} className="surface-card surface-card-hover overflow-hidden flex flex-col relative">
                <Link to={href} className="block bg-base-200 overflow-hidden">
                  <AnimalPhoto photoUrl={fav.photoUrl} animalType={fav.animalType} alt={fav.name} className="w-full h-52 object-cover" />
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    removeFavorite(fav.key);
                    showToast(t('已從收藏移除'), 'info');
                  }}
                  className="fav-btn fav-btn-overlay"
                  aria-pressed="true"
                  aria-label="取消收藏"
                  title="取消收藏"
                >
                  <Icon name="heart" className="w-4 h-4" />
                </button>
                <div className="p-4 flex-1 flex flex-col">
                  <div className="text-xs text-base-content/65 flex items-center gap-1.5 mb-1.5">
                    <span className="font-semibold text-secondary">{SOURCE_LABELS[fav.source] || ''}</span>
                    <span aria-hidden="true">·</span>
                    <span>{fav.animalType}</span>
                  </div>
                  <h2 className="font-display text-base font-bold line-clamp-1">
                    <Link to={href} className="hover:text-primary transition-colors">
                      {fav.name}
                    </Link>
                  </h2>
                  <p className="text-xs text-base-content/70 mt-1 line-clamp-1">{fav.subtitle}</p>
                  <div className="mt-auto pt-3 border-t border-base-content/10 flex items-center justify-between gap-2 text-xs text-base-content/65">
                    <span className="tabular-nums">收藏於 {formatAddedDate(fav.addedAt)}</span>
                    <Link to={href} className="text-primary font-semibold whitespace-nowrap hover:underline">
                      查看檔案 →
                    </Link>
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
