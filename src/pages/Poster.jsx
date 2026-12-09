// 走失協尋海報：帶入走失協尋資料，產生 A4 海報與 QR Code
import { useLayoutEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import qrcode from 'qrcode-generator';
import Icon from '../components/Icon.jsx';
import { EmptyState, ErrorAlert } from '../components/ui.jsx';
import { fetchLostReports } from '../lib/data.js';
import { useAsync } from '../hooks/useAsync.js';
import { useDocumentTitle } from '../hooks/useTheme.js';

// 以目前網站位置組出協尋檔案的完整網址，部署到任何網域都能正確指回
function getPetPageUrl(id) {
  const url = new URL('/pet', window.location.origin);
  url.search = new URLSearchParams({ source: 'lost', id }).toString();
  return url.toString();
}

function qrSvg(text) {
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  return qr.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
}

function getHeadline(animalType) {
  if (animalType === '犬') return '協尋走失狗狗';
  if (animalType === '貓') return '協尋走失貓咪';
  return '協尋走失毛孩';
}

function PosterPhoto({ item }) {
  const [broken, setBroken] = useState(false);
  const showImg = item.photoUrl && !broken;
  return (
    <>
      {showImg && <img src={item.photoUrl} alt={item.name} referrerPolicy="no-referrer" onError={() => setBroken(true)} />}
      <div className={`poster-photo-fallback ${showImg ? 'hidden' : 'flex'}`}>
        <Icon name={item.animalType === '貓' ? 'cat' : 'dog'} className="w-24 h-24" />
        <span>未提供照片</span>
      </div>
    </>
  );
}

function PosterSheet({ item, contact, reward }) {
  const place = `${item.city || ''} ${item.location || ''}`.trim();
  return (
    <>
      <header className="poster-banner">
        <p className="poster-banner-kicker">LOST PET · 請幫我回家</p>
        <h2 className="poster-banner-title">{getHeadline(item.animalType)}</h2>
      </header>
      <div className="poster-photo">
        <PosterPhoto item={item} />
      </div>
      <section className="poster-body">
        <h3 className="poster-name">{item.name}</h3>
        <p className={`poster-reward ${reward ? '' : 'hidden'}`}>{reward}</p>
        <dl className="poster-facts">
          <div>
            <dt>走失日期</dt>
            <dd>{item.date || '未提供'}</dd>
          </div>
          <div>
            <dt>走失地點</dt>
            <dd>{place || '未提供'}</dd>
          </div>
          <div>
            <dt>外觀特徵</dt>
            <dd>{item.features || '未提供特徵描述'}</dd>
          </div>
        </dl>
      </section>
      <footer className="poster-footer">
        <div className="poster-contact">
          <p className="poster-contact-label">看到牠請聯絡</p>
          <p className={`poster-contact-value ${contact ? '' : 'is-blank'}`}>{contact || '\u00a0'}</p>
          <p className="poster-contact-hint">請勿驚嚇追趕，記下時間地點並拍照即可</p>
        </div>
        <div className="poster-qr">
          <div className="poster-qr-code" dangerouslySetInnerHTML={{ __html: qrSvg(getPetPageUrl(item.id)) }}></div>
          <p>掃描查看最新協尋資訊</p>
        </div>
      </footer>
      <p className="poster-credit">浪浪回家 Stray Home · 台灣流浪動物公益通報平台</p>
    </>
  );
}

const host = window.location.hostname;
const IS_LOCAL = host === 'localhost' || host === '127.0.0.1' || host === '' || host === '[::1]';

export default function Poster() {
  const id = useSearchParams()[0].get('id') || '';
  const result = useAsync(() => (id ? fetchLostReports() : Promise.resolve([])), [id]);
  const item = (result.data || []).find((p) => p.id === id);
  const [contact, setContact] = useState('');
  const [reward, setReward] = useState('');
  const scalerRef = useRef(null);
  const sheetRef = useRef(null);
  useDocumentTitle(item ? `${item.name} 協尋海報 — 浪浪回家 Stray Home` : '走失協尋海報 — 浪浪回家 Stray Home');

  // 預覽時把 A4 海報等比縮小塞進版面，列印時恢復原尺寸
  useLayoutEffect(() => {
    const fit = () => {
      const scaler = scalerRef.current;
      const sheet = sheetRef.current;
      if (!scaler || !sheet) return;
      const scale = Math.min(1, scaler.clientWidth / sheet.offsetWidth);
      sheet.style.transform = scale < 1 ? `scale(${scale})` : '';
      scaler.style.height = `${sheet.offsetHeight * scale}px`;
    };
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, [item, contact, reward]);

  const empty = !id
    ? ['缺少協尋編號', '請從走失協尋的詳細頁面點選「製作協尋海報」進入。']
    : result.data && !item
      ? ['找不到此筆走失協尋', '可能尚未同步或已移除。']
      : null;

  return (
    <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="no-print mb-6 flex flex-wrap items-center justify-between gap-4">
        <Link to={id ? `/pet?source=lost&id=${encodeURIComponent(id)}` : '/reports?source=lost'} className="text-sm text-base-content/70 hover:text-primary inline-flex items-center gap-1">
          <Icon name="arrow-left" className="w-4 h-4" />
          <span>返回協尋檔案</span>
        </Link>
      </div>

      <div className="no-print">
        <ErrorAlert message={result.error} onRetry={() => result.reload()} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <aside className="no-print lg:col-span-4 surface-card p-6 space-y-5 lg:sticky lg:top-24">
          <div>
            <h1 className="font-display text-2xl font-bold">走失協尋海報</h1>
            <p className="text-sm text-base-content/70 mt-1 leading-relaxed">自動帶入協尋資料並產生 QR Code，路人掃描即可看到線上最新資訊。列印成 A4 張貼，或在列印視窗選「另存為 PDF」。</p>
          </div>
          <div>
            <label htmlFor="poster-contact" className="block text-xs font-medium text-base-content/70 mb-1">
              聯絡電話（選填）
            </label>
            <input id="poster-contact" type="text" maxLength={40} value={contact} onChange={(e) => setContact(e.target.value)} placeholder="例如 0912-345-678" className="input input-bordered input-sm w-full" />
            <p className="text-xs text-base-content/60 mt-1 leading-relaxed">只會印在海報上，不會上傳或儲存。留空則印出空白欄位，可以手寫。</p>
          </div>
          <div>
            <label htmlFor="poster-reward" className="block text-xs font-medium text-base-content/70 mb-1">
              酬謝說明（選填）
            </label>
            <input id="poster-reward" type="text" maxLength={40} value={reward} onChange={(e) => setReward(e.target.value)} placeholder="例如 尋獲必有重謝" className="input input-bordered input-sm w-full" />
          </div>
          <div className="flex flex-wrap gap-2 pt-1">
            <button type="button" onClick={() => window.print()} disabled={!item} className="btn btn-primary whitespace-nowrap">
              <Icon name="printer" className="w-4 h-4" />
              <span>列印／另存 PDF</span>
            </button>
          </div>
          {IS_LOCAL && (
            <p className="text-xs text-warning leading-relaxed">目前在本機預覽，QR Code 指向本機網址，別人的手機掃了打不開。網站部署上線後再列印，QR Code 就會指向正式網址。</p>
          )}
        </aside>

        <div className="lg:col-span-8">
          {empty ? (
            <EmptyState title={empty[0]} description={empty[1]} ctaHref="/reports?source=lost" ctaLabel="瀏覽走失協尋" />
          ) : (
            <div ref={scalerRef} className="poster-scaler">
              <div ref={sheetRef} className="poster-sheet" data-theme="strayhome">
                {item ? <PosterSheet item={item} contact={contact.trim()} reward={reward.trim()} /> : <div className="p-16 text-center text-sm text-neutral-500">正在載入協尋資料...</div>}
              </div>
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
