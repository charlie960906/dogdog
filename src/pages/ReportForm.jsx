// 通報路上發現 / 刊登走失協尋 共用頁面（送到 Google Forms）
// 右上角切換鈕只換顯示哪一個表單，不重新載入；兩個表單都保留已填內容，網址與上一頁／下一頁正常運作。
import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import { TAIWAN_CITIES } from '../lib/config.js';
import { submitGoogleForm } from '../lib/data.js';
import { showToast } from '../lib/theme.js';
import { useDocumentTitle } from '../hooks/useTheme.js';

const today = () => new Date().toISOString().slice(0, 10);
const EMPTY = { name: '', animalType: '', date: '', city: '', location: '', features: '', photo: '', contact: '' };

const TEXT = {
  found: {
    title: '通報路上發現 — 浪浪回家 Stray Home',
    eyebrow: '民眾目擊通報',
    eyebrowTone: 'text-primary',
    h1: '通報路上發現的浪浪',
    intro: '請填寫動物出現的日期、縣市地點與外觀特徵。送出後會直接記錄至系統表單；您填寫的聯絡方式會公開顯示在通報詳細頁，方便知道線索的民眾與您聯繫。',
    dateLabel: '發現日期',
    locationLabel: '詳細地點或地標',
    locationPlaceholder: '例如：大安森林公園 3 號出口旁',
    featuresLabel: '外觀特徵與現場狀況',
    featuresPlaceholder: '例如：黃色中型米克斯、戴紅色項圈、右耳有剪耳、親人可靠近...',
    contactLabel: '通報人聯絡方式（會公開顯示在通報頁面）',
    submit: '送出發現通報',
    submitClass: 'btn-primary',
    errDate: '請填寫發現日期',
    errLocation: '請填寫發現地點或地標',
    errFeatures: '請描述外觀特徵或現場狀況（至少 4 個字）',
    errContact: '請填寫聯絡方式（會公開顯示在通報頁面）',
    okTitle: '發現通報已成功送出至 Google Forms！',
    okText: '感謝您的熱心協助，資料將同步至通報試算表，聯絡方式會顯示在通報詳細頁。',
    toast: '發現通報送出成功',
  },
  lost: {
    title: '刊登走失寵物 — 浪浪回家 Stray Home',
    eyebrow: '走失協尋刊登',
    eyebrowTone: 'text-accent',
    h1: '刊登走失寵物協尋',
    intro: '請詳述毛孩名字、走失日期地點與身上特徵（如項圈顏色、晶片與否、剪耳記號等）。您填寫的聯絡方式會公開顯示在協尋詳細頁，方便看到毛孩的民眾與您聯繫。',
    dateLabel: '走失日期',
    locationLabel: '走失地點或最後目擊處',
    locationPlaceholder: '例如：板橋區文化路二段近江子翠站',
    featuresLabel: '毛色、性別、體型與辨識特徵',
    featuresPlaceholder: '例如：公橘白貓、已結紮無剪耳、膽小怕生、有植入晶片...',
    contactLabel: '飼主聯絡方式（會公開顯示在協尋頁面）',
    submit: '送出走失協尋',
    submitClass: 'btn-secondary',
    errDate: '請填寫走失日期',
    errLocation: '請填寫走失地點',
    errFeatures: '請詳述毛色與外觀特徵（至少 4 個字）',
    errContact: '請填寫聯絡方式（會公開顯示在協尋頁面）',
    okTitle: '走失協尋已成功送出至 Google Forms！',
    okText: '祝毛孩早日平安回家；您的聯絡方式會顯示在協尋詳細頁，方便民眾與您聯繫。',
    toast: '走失協尋送出成功',
  },
};

const Req = () => <span className="text-error">*</span>;

function ReportForm({ kind = 'found', hidden = false }) {
  const tx = TEXT[kind];
  const isLost = kind === 'lost';
  const [form, setForm] = useState({ ...EMPTY, date: today() });
  const [feedback, setFeedback] = useState(null); // { type: 'error'|'success'|'fail', ... }
  const [submitting, setSubmitting] = useState(false);
  const id = (f) => `${kind}-${f}`;
  const bind = (key) => ({ id: id(key), name: key, value: form[key], onChange: (e) => setForm((s) => ({ ...s, [key]: e.target.value })) });

  const fillGps = () => {
    if (!navigator.geolocation) {
      showToast('您的瀏覽器不支援定位功能', 'error');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coordsText = `${pos.coords.latitude.toFixed(5)}, ${pos.coords.longitude.toFixed(5)}`;
        setForm((s) => ({ ...s, location: s.location.trim() ? `${s.location.trim()} (${coordsText})` : coordsText }));
        showToast('已帶入目前經緯度座標');
      },
      () => showToast('無法取得定位權限', 'error')
    );
  };

  const onSubmit = async (e) => {
    e.preventDefault();
    setFeedback(null);
    const v = Object.fromEntries(Object.entries(form).map(([k, val]) => [k, val.trim()]));
    const errors = [];
    if (isLost && !v.name) errors.push('請填寫寵物名字');
    if (!v.animalType) errors.push('請選擇動物種類');
    if (!v.date) errors.push(tx.errDate);
    if (!v.city) errors.push('請選擇縣市');
    if (!v.location || v.location.length < 2) errors.push(tx.errLocation);
    if (!v.features || v.features.length < 4) errors.push(tx.errFeatures);
    if (v.photo && !/^https?:\/\/.+/i.test(v.photo)) errors.push('照片網址需為 http:// 或 https:// 開頭');
    if (!v.contact || v.contact.length < 4) errors.push(tx.errContact);
    if (errors.length > 0) {
      setFeedback({ type: 'error', message: errors.join('、') });
      return;
    }

    setSubmitting(true);
    try {
      const { name, ...rest } = v;
      await submitGoogleForm(kind, isLost ? { name, ...rest } : rest);
      setFeedback({ type: 'success' });
      setForm({ ...EMPTY, date: today() });
      showToast(tx.toast);
    } catch (err) {
      setFeedback({ type: 'fail', message: err.message || '請檢查網路連線後重試' });
    } finally {
      setSubmitting(false);
    }
  };

  const animalTypeField = (
    <div>
      <label htmlFor={id('animalType')} className="block text-sm font-medium mb-1">
        動物種類 <Req />
      </label>
      <select {...bind('animalType')} required className="select select-bordered w-full">
        <option value="">請選擇動物種類</option>
        <option value="狗">狗（犬）</option>
        <option value="貓">貓</option>
        <option value="其他">其他</option>
      </select>
    </div>
  );
  const dateField = (
    <div>
      <label htmlFor={id('date')} className="block text-sm font-medium mb-1">
        {tx.dateLabel} <Req />
      </label>
      <input {...bind('date')} type="date" required className="input input-bordered w-full" />
    </div>
  );
  const cityField = (
    <div>
      <label htmlFor={id('city')} className="block text-sm font-medium mb-1">
        縣市 <Req />
      </label>
      <select {...bind('city')} required className="select select-bordered w-full">
        <option value="">請選擇縣市</option>
        {TAIWAN_CITIES.map((c) => (
          <option key={c} value={c}>
            {c}
          </option>
        ))}
      </select>
    </div>
  );
  const locationField = (
    <div>
      <label htmlFor={id('location')} className="block text-sm font-medium mb-1">
        {tx.locationLabel} <Req />
      </label>
      <div className="flex gap-2">
        <input {...bind('location')} type="text" required placeholder={tx.locationPlaceholder} className="input input-bordered w-full" />
        <button type="button" onClick={fillGps} title="帶入目前 GPS 座標" className="btn btn-outline btn-square shrink-0">
          <Icon name="map-pin" className="w-4 h-4" />
        </button>
      </div>
    </div>
  );

  return (
      <div className={`surface-card p-6 sm:p-8 ${hidden ? 'hidden' : ''}`}>
        <form noValidate onSubmit={onSubmit} className="space-y-5">
          {isLost ? (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor={id('name')} className="block text-sm font-medium mb-1">
                    寵物名字 <Req />
                  </label>
                  <input {...bind('name')} type="text" required placeholder="例如：小橘、黑糖" className="input input-bordered w-full" />
                </div>
                {animalTypeField}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {dateField}
                {cityField}
              </div>
              {locationField}
            </>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {animalTypeField}
                {dateField}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {cityField}
                {locationField}
              </div>
            </>
          )}

          <div>
            <label htmlFor={id('features')} className="block text-sm font-medium mb-1">
              {tx.featuresLabel} <Req />
            </label>
            <textarea {...bind('features')} rows="3" required placeholder={tx.featuresPlaceholder} className="textarea textarea-bordered w-full"></textarea>
          </div>

          <div>
            <label htmlFor={id('photo')} className="block text-sm font-medium mb-1">
              照片網址（選填）
            </label>
            <input {...bind('photo')} type="url" placeholder="https://..." className="input input-bordered w-full" />
            {!isLost && <p className="text-xs text-base-content/60 mt-1">請填入公開可讀取的圖片連結（http:// 或 https://）。</p>}
          </div>

          <div>
            <label htmlFor={id('contact')} className="block text-sm font-medium mb-1">
              {tx.contactLabel} <Req />
            </label>
            <input {...bind('contact')} type="text" required placeholder="手機號碼、LINE ID 或 Email" className="input input-bordered w-full" />
          </div>

          {feedback?.type === 'error' && (
            <div role="alert" className="alert alert-error text-sm">
              <Icon name="alert-circle" className="w-5 h-5 shrink-0" />
              <div>
                <p className="font-semibold">請修正以下欄位：</p>
                <p>{feedback.message}</p>
              </div>
            </div>
          )}
          {feedback?.type === 'success' && (
            <div role="status" className="alert alert-success text-sm">
              <Icon name="check-circle-2" className="w-5 h-5 shrink-0" />
              <div>
                <p className="font-semibold">{tx.okTitle}</p>
                <p className="opacity-90">{tx.okText}</p>
              </div>
            </div>
          )}
          {feedback?.type === 'fail' && (
            <div role="alert" className="alert alert-error text-sm">
              <Icon name="alert-circle" className="w-5 h-5 shrink-0" />
              <span>送出失敗：{feedback.message}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <Link to="/" className="btn btn-ghost">
              返回首頁
            </Link>
            <button type="submit" disabled={submitting} className={`btn ${tx.submitClass} min-w-[160px]`}>
              {submitting ? (
                <>
                  <span className="loading loading-spinner loading-xs"></span> 送出中...
                </>
              ) : (
                tx.submit
              )}
            </button>
          </div>
        </form>
      </div>
  );
}

const SWITCHES = [
  { kind: 'found', to: '/report-found', icon: 'eye', label: '通報發現' },
  { kind: 'lost', to: '/report-lost', icon: 'search', label: '刊登走失' },
];

export default function ReportPage() {
  const { pathname } = useLocation();
  const kind = pathname.startsWith('/report-lost') ? 'lost' : 'found';
  const tx = TEXT[kind];
  useDocumentTitle(tx.title);
  // 第一次切換到另一個表單時才建立它，之後兩個表單都保留在頁面上（只切換顯示）
  const [mounted, setMounted] = useState({ [kind]: true });
  if (!mounted[kind]) setMounted((m) => ({ ...m, [kind]: true }));

  return (
    <main className="flex-1 max-w-3xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-10">
      <header className="mb-8 flex flex-col-reverse sm:flex-row sm:items-start sm:justify-between gap-4">
        <div>
          <p className={`text-xs font-medium ${tx.eyebrowTone} mb-2`}>{tx.eyebrow}</p>
          <h1 className="font-display text-3xl font-bold">{tx.h1}</h1>
          <p className="text-sm text-base-content/75 mt-2 leading-relaxed report-intro">{tx.intro}</p>
        </div>
        <nav aria-label="切換通報類型" className="join shrink-0 self-start shadow-sm">
          {SWITCHES.map((sw) => (
            <Link
              key={sw.kind}
              to={sw.to}
              aria-current={sw.kind === kind ? 'page' : undefined}
              className={`btn btn-sm join-item gap-1.5 ${sw.kind === kind ? 'btn-primary' : 'btn-ghost bg-base-200/60'}`}
            >
              <Icon name={sw.icon} className="w-4 h-4" />
              <span>{sw.label}</span>
            </Link>
          ))}
        </nav>
      </header>

      {SWITCHES.map((sw) => (mounted[sw.kind] || sw.kind === kind ? <ReportForm key={sw.kind} kind={sw.kind} hidden={sw.kind !== kind} /> : null))}
    </main>
  );
}
