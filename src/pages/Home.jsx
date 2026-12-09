import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import { AnimalPhoto, EmptyState, ErrorAlert, ReportCard, SkeletonCards } from '../components/ui.jsx';
import { SITE_CONFIG } from '../lib/config.js';
import { fetchAnimalNews, fetchCommunityReports, fetchOpenAdoptAnimals, fetchShelters } from '../lib/data.js';
import { formatDateTime } from '../lib/theme.js';
import { useAsync } from '../hooks/useAsync.js';
import { useDocumentTitle } from '../hooks/useTheme.js';

const HOME_REPORT_LIMIT = 6;
const WHEEL_COLORS = ['#D96B27', '#1F5E3B', '#C87D28', '#3D7A5A', '#A8521E', '#2F6F4E'];

function pickWheelCandidates(allOpen) {
  if (!allOpen || allOpen.length === 0) return [];
  const shuffled = [...allOpen];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled.slice(0, 6);
}

// 緣分推薦轉盤繪製：依顯示尺寸與螢幕像素密度建立高解析度畫布，避免模糊
function drawRouletteWheel(canvas, candidates) {
  if (!canvas || candidates.length === 0) return;
  const size = canvas.clientWidth || 320;
  const scale = Math.max(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(size * scale);
  canvas.height = Math.round(size * scale);
  const ctx = canvas.getContext('2d');
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.imageSmoothingEnabled = true;

  const cx = size / 2;
  const cy = size / 2;
  const radius = size / 2 - 2;
  const hubRadius = Math.round(size * 0.085);
  const slice = (2 * Math.PI) / candidates.length;
  const fontSize = Math.round(size * 0.047);

  ctx.clearRect(0, 0, size, size);

  candidates.forEach((pet, idx) => {
    const startAngle = idx * slice - Math.PI / 2;
    const endAngle = startAngle + slice;
    const midAngle = startAngle + slice / 2;

    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, radius, startAngle, endAngle);
    ctx.closePath();
    ctx.fillStyle = WHEEL_COLORS[idx % WHEEL_COLORS.length];
    ctx.fill();
    const glow = ctx.createRadialGradient(cx, cy, hubRadius, cx, cy, radius);
    glow.addColorStop(0, 'rgba(255,255,255,0.10)');
    glow.addColorStop(1, 'rgba(0,0,0,0.08)');
    ctx.fillStyle = glow;
    ctx.fill();

    ctx.strokeStyle = 'rgba(251,249,245,0.9)';
    ctx.lineWidth = 2;
    ctx.lineJoin = 'round';
    ctx.stroke();

    // 文字：左半邊翻轉 180°，讓初始畫面每一格都是正向可讀
    const city = pet.city ? pet.city.slice(0, 2) : '';
    const line1 = `${city}${pet.animalType || ''}`;
    const line2 = (pet.color || '').slice(0, 4);
    const flip = Math.cos(midAngle) < -0.01;
    const textX = radius * 0.6;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(flip ? midAngle + Math.PI : midAngle);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#FFFDF9';
    ctx.shadowColor = 'rgba(0,0,0,0.25)';
    ctx.shadowBlur = 2;
    ctx.shadowOffsetY = 1;
    const x = flip ? -textX : textX;
    if (line2) {
      ctx.font = `700 ${fontSize}px "Noto Sans TC", "Microsoft JhengHei", sans-serif`;
      ctx.fillText(line1, x, -fontSize * 0.62);
      ctx.font = `500 ${Math.round(fontSize * 0.85)}px "Noto Sans TC", "Microsoft JhengHei", sans-serif`;
      ctx.globalAlpha = 0.9;
      ctx.fillText(line2, x, fontSize * 0.68);
    } else {
      ctx.font = `700 ${fontSize}px "Noto Sans TC", "Microsoft JhengHei", sans-serif`;
      ctx.fillText(line1, x, 0);
    }
    ctx.restore();
  });

  ctx.beginPath();
  ctx.arc(cx, cy, radius - 1, 0, 2 * Math.PI);
  ctx.strokeStyle = 'rgba(251,249,245,0.6)';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.18)';
  ctx.shadowBlur = 6;
  ctx.beginPath();
  ctx.arc(cx, cy, hubRadius, 0, 2 * Math.PI);
  ctx.fillStyle = '#FBF9F5';
  ctx.fill();
  ctx.restore();
  ctx.beginPath();
  ctx.arc(cx, cy, hubRadius, 0, 2 * Math.PI);
  ctx.strokeStyle = '#D96B27';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, hubRadius * 0.32, 0, 2 * Math.PI);
  ctx.fillStyle = '#D96B27';
  ctx.fill();
}

function KpiCard({ label, value, note, tone }) {
  return (
    <div className="surface-card p-5">
      <p className="text-xs text-base-content/65">{label}</p>
      <p className={`text-2xl sm:text-3xl font-bold tabular-nums mt-1 ${tone}`}>{value}</p>
      <p className="text-xs text-base-content/55 mt-1">{note}</p>
    </div>
  );
}

const fmt = (n) => (typeof n === 'number' ? n.toLocaleString('zh-TW') : '—');

function WheelResult({ pet }) {
  const detailUrl = `/pet?source=gov&id=${encodeURIComponent(pet.acceptNum)}`;
  const shelterUrl = `/shelter?name=${encodeURIComponent(pet.shelterName)}`;
  return (
    <div className="grid grid-cols-1 sm:grid-cols-12 gap-5 items-center w-full">
      <div className="sm:col-span-5 rounded-xl overflow-hidden bg-base-200 h-52">
        <AnimalPhoto photoUrl={pet.photoUrl} animalType={pet.animalType} alt={`${pet.breed} ${pet.color}`} className="w-full h-full object-cover" />
      </div>
      <div className="sm:col-span-7 space-y-3">
        <div className="text-xs text-base-content/65">
          <span className="font-semibold text-secondary">{pet.adoptStatus}</span>
          <span aria-hidden="true"> · </span>
          <span className="tabular-nums">{pet.acceptNum}</span>
        </div>
        <h3 className="font-display text-2xl font-bold">
          {pet.breed}（{pet.animalType}）
        </h3>
        <p className="text-sm text-base-content/75">
          性別：{pet.sex} · 毛色：{pet.color} · 絕育：{pet.neutered}
        </p>
        <p className="text-sm text-base-content/75">
          所在收容所：
          <Link to={shelterUrl} className="underline hover:text-primary font-medium">
            {pet.shelterName}
          </Link>
        </p>
        <p className="text-xs text-base-content/60">
          入所日期：{pet.intakeDate || '未詳'} {pet.daysInShelter !== null ? `（已入所 ${pet.daysInShelter} 天）` : ''}
        </p>
        <div className="flex flex-wrap gap-2 pt-2">
          <Link to={detailUrl} className="btn btn-primary btn-sm whitespace-nowrap">
            查看動物檔案
          </Link>
          <Link to={shelterUrl} className="btn btn-outline btn-sm whitespace-nowrap">
            前往收容所資訊
          </Link>
        </div>
      </div>
    </div>
  );
}

function RouletteSection() {
  const adopt = useAsync(() => fetchOpenAdoptAnimals());
  const [candidates, setCandidates] = useState([]);
  const [rotation, setRotation] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const [selected, setSelected] = useState(null);
  const [hint, setHint] = useState('載入政府開放認養資料中...');
  const canvasRef = useRef(null);

  const reshuffle = useCallback(() => {
    const list = pickWheelCandidates(adopt.data);
    setCandidates(list);
    setSelected(list[0] || null);
  }, [adopt.data]);

  useEffect(() => {
    if (adopt.data) {
      reshuffle();
      setHint(adopt.data.length ? '點擊「轉動緣分轉盤」隨機抽選一位待認養毛孩' : '目前無開放認養資料');
    } else if (adopt.error) {
      setHint('無法載入轉盤資料');
    }
  }, [adopt.data, adopt.error, reshuffle]);

  useEffect(() => {
    drawRouletteWheel(canvasRef.current, candidates);
    let timer = null;
    const onResize = () => {
      clearTimeout(timer);
      timer = setTimeout(() => drawRouletteWheel(canvasRef.current, candidates), 150);
    };
    window.addEventListener('resize', onResize);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('resize', onResize);
    };
  }, [candidates]);

  const spin = () => {
    if (spinning || candidates.length === 0) return;
    setSpinning(true);
    const targetIndex = Math.floor(Math.random() * candidates.length);
    const sliceDeg = 360 / candidates.length;
    // 指針在正上方：讓目標格的中心轉到上方
    const targetAngleInCycle = 360 - (targetIndex + 0.5) * sliceDeg;
    const currentMod = rotation % 360;
    setRotation(rotation + 360 * 5 + ((targetAngleInCycle - currentMod + 360) % 360));
    setTimeout(() => {
      setSpinning(false);
      const pet = candidates[targetIndex];
      setSelected(pet);
      if (pet) setHint(`推薦毛孩：${pet.shelterName} · ${pet.breed}`);
    }, 3250);
  };

  return (
    <section className="bg-base-200/60 border-y border-base-content/10 py-12">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8">
          <div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold">緣分推薦轉盤</h2>
            <p className="text-sm text-base-content/70 mt-1">從政府全國收容公告「開放認養」名單中隨機抽出 6 位毛孩，轉動轉盤遇見你的有緣浪浪。</p>
          </div>
          <div className="flex gap-2 shrink-0">
            <button type="button" onClick={spin} disabled={spinning} className="btn btn-primary whitespace-nowrap shrink-0">
              <Icon name="disc" className="w-4 h-4" />
              <span>轉動緣分轉盤</span>
            </button>
            <button type="button" onClick={reshuffle} className="btn btn-outline whitespace-nowrap shrink-0">
              換一組毛孩
            </button>
          </div>
        </div>

        <ErrorAlert message={adopt.error} />

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-5 flex flex-col items-center justify-center">
            <div className="relative w-72 h-72 sm:w-80 sm:h-80">
              <div className="absolute -top-3 left-1/2 -translate-x-1/2 z-20 w-0 h-0 border-l-[12px] border-r-[12px] border-t-[20px] border-l-transparent border-r-transparent border-t-primary drop-shadow"></div>
              <canvas
                ref={canvasRef}
                width="320"
                height="320"
                style={{ transform: `rotate(${rotation}deg)` }}
                className="w-full h-full rounded-full shadow-lg border-4 border-base-100 transition-transform duration-[3200ms] ease-[cubic-bezier(0.16,1,0.3,1)]"
              ></canvas>
            </div>
            <p className="text-xs text-base-content/65 mt-4 text-center">{hint}</p>
          </div>

          <div className="lg:col-span-7">
            <div className="surface-card p-6 min-h-[260px] flex items-center justify-center">
              {adopt.error ? (
                <p className="text-sm text-error">政府收容資料讀取失敗，請稍後重試。</p>
              ) : selected ? (
                <WheelResult pet={selected} />
              ) : (
                <p className="text-sm text-base-content/65">正在從全國收容公告載入開放認養動物...</p>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function NewsList() {
  const news = useAsync(() => fetchAnimalNews());
  if (news.loading) return <div className="py-8 text-sm text-base-content/60">正在載入新文易數最新動保新聞...</div>;
  if (news.error) return <ErrorAlert message={news.error} onRetry={() => news.reload(true)} />;
  const top5 = (news.data || []).slice(0, 5);
  if (top5.length === 0) return <div className="py-8 text-sm text-base-content/60">目前新文易數 API 尚無符合動保關鍵字的近期新聞。</div>;
  return top5.map((article) => (
    <article key={article.url || article.id} className="py-4 flex flex-col gap-1.5">
      <div className="text-xs text-base-content/60 flex items-center gap-2">
        <span className="font-medium text-secondary">{article.mediaTitle}</span>
        <span aria-hidden="true">·</span>
        <span className="tabular-nums">{formatDateTime(article.publishedAt)}</span>
      </div>
      <h3 className="font-semibold text-base text-base-content leading-snug">
        <a href={article.url} target="_blank" rel="noopener noreferrer" className="hover:text-primary transition-colors">
          {article.title}
        </a>
      </h3>
      {article.summary && <p className="text-sm text-base-content/70 line-clamp-2">{article.summary}</p>}
    </article>
  ));
}

function TwelveNights() {
  const [idx, setIdx] = useState(0);
  const vid = SITE_CONFIG.youtubeVideos[idx];
  return (
    <div className="surface-card p-5">
      <div className="flex items-center justify-between gap-3 mb-3">
        <h2 className="font-display text-xl font-bold">生命教育影像《十二夜》</h2>
        <div className="join">
          {['完整版', '正式預告'].map((label, i) => (
            <button key={label} type="button" onClick={() => setIdx(i)} className={`btn btn-xs join-item ${i === idx ? 'btn-primary' : 'btn-ghost'}`}>
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="aspect-video w-full rounded-xl overflow-hidden bg-base-300">
        <iframe
          className="w-full h-full"
          src={`https://www.youtube.com/embed/${vid.id}`}
          title="《十二夜》Twelve Nights 紀錄片"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          allowFullScreen
          loading="lazy"
        ></iframe>
      </div>
      <p className="text-sm text-base-content/75 mt-3 leading-relaxed">{vid.description}</p>
      <div className="flex items-center justify-between gap-3 mt-4 pt-3 border-t border-base-content/10 text-xs">
        <Link to="/timeline" className="text-secondary font-medium hover:underline">
          閱讀台灣零撲殺政策時間軸 →
        </Link>
        <a href={vid.url} target="_blank" rel="noopener noreferrer" className="text-base-content/70 hover:text-primary">
          在 YouTube 開啟
        </a>
      </div>
    </div>
  );
}

// 首頁的「流浪狗熱點分析」入口：介紹 YOLO 鏡頭辨識 + 熱區地圖
function HotspotTeaser() {
  const steps = [
    { icon: 'camera', title: '鏡頭即時辨識', text: '校園鏡頭以 YOLOv8 模型判斷畫面中是否有狗，並追蹤數量。' },
    { icon: 'activity', title: '定時回報雲端', text: '每 10 秒把各監測點的狗狗數量上傳到 Firebase 資料庫。' },
    { icon: 'flame', title: '結合民眾通報', text: '鏡頭偵測加上本站民眾通報與走失協尋，依熱度排名，地圖上標出高 / 中 / 低熱區。' },
  ];
  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
      <div className="surface-card p-6 sm:p-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
        <div className="lg:col-span-5">
          <p className="text-xs font-medium tracking-wide text-secondary mb-2">AI 鏡頭 × 即時地圖</p>
          <h2 className="font-display text-2xl sm:text-3xl font-bold">流浪狗熱點分析</h2>
          <p className="text-sm text-base-content/75 mt-3 leading-relaxed">
            把監視鏡頭變成「浪浪觀測站」：YOLO 模型自動數出畫面裡的狗狗，系統再依時間與位置找出浪浪最常出沒的熱區，協助志工規劃餵食、結紮（TNR）與救援路線。
          </p>
          <Link to="/hotspot" className="btn btn-primary mt-6 whitespace-nowrap">
            <Icon name="map-pinned" className="w-4 h-4" />
            <span>查看即時熱點地圖</span>
          </Link>
        </div>
        <ol className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-3 gap-4">
          {steps.map((s, i) => (
            <li key={s.title} className="rounded-xl bg-base-200 p-5">
              <div className="flex items-center gap-2 text-primary">
                <Icon name={s.icon} className="w-5 h-5" />
                <span className="text-xs font-semibold tabular-nums">STEP {i + 1}</span>
              </div>
              <h3 className="font-semibold mt-3">{s.title}</h3>
              <p className="text-xs text-base-content/70 mt-1.5 leading-relaxed">{s.text}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

export default function Home() {
  useDocumentTitle('浪浪回家 Stray Home — 台灣流浪動物公益通報與認養平台');
  const reports = useAsync(({ forceRefresh }) => fetchCommunityReports({ forceRefresh }));
  const adoptCount = useAsync(() => fetchOpenAdoptAnimals().then((l) => l.length));
  const shelterCount = useAsync(() => fetchShelters().then((l) => l.length));

  const items = reports.data?.items || [];

  return (
    <main className="flex-1">
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-10 pb-10">
        <div className="max-w-3xl">
          <p className="text-xs font-medium tracking-wide text-secondary mb-3">台灣流浪動物公益協尋與公立收容資訊平台</p>
          <h1 className="font-display text-3xl sm:text-4xl lg:text-5xl font-bold leading-tight text-base-content">讓每一隻在外徘徊的毛孩，都被安全看見並找到回家的路</h1>
          <p className="text-base text-base-content/75 mt-5 leading-relaxed">
            在街角發現需要協助的浪浪，或是心愛的寵物意外走失？透過即時通報協尋、全國公立動物之家認養資料與互動地圖，我們一起縮短牠們等待的時間。
          </p>
          <div className="flex flex-wrap items-center gap-3 mt-7">
            <Link to="/report-found" className="btn btn-primary whitespace-nowrap shrink-0">
              通報路上發現
            </Link>
            <Link to="/report-lost" className="btn btn-secondary whitespace-nowrap shrink-0">
              刊登走失協尋
            </Link>
            <Link to="/adopt" className="btn btn-outline whitespace-nowrap shrink-0">
              查詢政府待認養
            </Link>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mt-8">
          <KpiCard label="民眾通報發現" value={fmt(reports.data?.found.length)} note="本站通報試算表即時讀取" tone="text-primary" />
          <KpiCard label="走失寵物協尋" value={fmt(reports.data?.lost.length)} note="飼主刊登協尋案件" tone="text-accent" />
          <KpiCard label="政府開放認養" value={fmt(adoptCount.data)} note="全國公立收容所適合認養" tone="text-secondary" />
          <KpiCard label="全台公立收容所" value={fmt(shelterCount.data)} note="各縣市動物之家據點" tone="text-base-content" />
        </div>
      </section>

      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 border-t border-base-content/10">
        <div className="flex items-end justify-between gap-4 mb-6">
          <div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold">本站即時通報與協尋</h2>
            <p className="text-sm text-base-content/70 mt-1">同步自 Google Sheets 民眾通報資料，聯絡方式受隱私保護不公開顯示。</p>
          </div>
          <Link to="/reports" className="btn btn-sm btn-outline whitespace-nowrap shrink-0">
            查看全部通報與協尋
          </Link>
        </div>

        {reports.error && <ErrorAlert message={reports.error} onRetry={() => reports.reload(true)} />}
        {reports.data?.partialErrors?.length > 0 && <ErrorAlert message={`部分通報資料讀取失敗：${reports.data.partialErrors.join('；')}`} />}

        {reports.loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            <SkeletonCards count={6} />
          </div>
        ) : reports.error ? null : items.length === 0 ? (
          <EmptyState
            title="目前尚無民眾通報或走失協尋紀錄"
            description="資料表目前為空白狀態（真實讀取自 Google Sheets）。若您在路上發現需要幫助的浪浪或遺失毛孩，歡迎立即填寫表單通報。"
            ctaHref="/report-found"
            ctaLabel="立即通報發現"
          />
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {items.slice(0, HOME_REPORT_LIMIT).map((item) => (
              <ReportCard key={`${item.source}-${item.id}`} item={item} />
            ))}
          </div>
        )}
      </section>

      <RouletteSection />

      <HotspotTeaser />

      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 border-t border-base-content/10">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
          <div className="lg:col-span-7">
            <div className="flex items-end justify-between gap-4 mb-6">
              <div>
                <h2 className="font-display text-2xl font-bold">最新動保消息</h2>
                <p className="text-xs text-base-content/65 mt-1">即時擷取台灣動保與認養新聞 · 資料來源：新文易數 tag.observe.tw</p>
              </div>
              <Link to="/news" className="btn btn-sm btn-outline whitespace-nowrap shrink-0">
                查看全部新聞
              </Link>
            </div>
            <div className="divide-y divide-base-content/10 border-t border-b border-base-content/10">
              <NewsList />
            </div>
          </div>
          <div className="lg:col-span-5">
            <TwelveNights />
          </div>
        </div>
      </section>
    </main>
  );
}
