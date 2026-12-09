import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useDocumentTitle } from '../hooks/useTheme.js';

// 1. 毛孩配對測驗
function evaluateMatch({ housing, time, activity, exp, noise }) {
  let catScore = 0;
  let dogScore = 0;
  if (housing === 'studio') catScore += 3;
  if (housing === 'apt') {
    catScore += 2;
    dogScore += 2;
  }
  if (housing === 'house') dogScore += 3;
  if (time === 'low') catScore += 3;
  if (time === 'mid') {
    catScore += 1;
    dogScore += 2;
  }
  if (time === 'high') dogScore += 3;
  if (activity === 'indoor') catScore += 3;
  if (activity === 'moderate') dogScore += 2;
  if (activity === 'outdoor') dogScore += 4;
  if (noise === 'strict') catScore += 3;
  if (noise === 'normal') dogScore += 1;

  const isCat = catScore >= dogScore;
  return {
    species: isCat ? '貓' : '犬',
    title: isCat ? '最適合您的夥伴：親人或獨立型家貓' : '最適合您的夥伴：陪伴型中型／小型犬',
    desc: isCat
      ? '依據您的居住空間與作息節奏，不需要每天外出遛放、對鄰居噪音影響低的貓咪能與您自在共居。'
      : '您擁有穩定的戶外運動習慣與陪伴時間，非常適合需要日常散步互動的台灣米克斯犬！',
    ageAdvice:
      exp === 'first'
        ? '建議優先考慮 1 歲以上成犬／成貓，個性穩定且作息較容易建立。'
        : '您具備照護基礎，可依時間安排選擇成寵或需要較多社會化陪伴的幼年毛孩。',
  };
}

// 2. 花費試算
const BASE_COSTS = {
  cat: {
    label: '貓咪',
    food: { basic: 900, balanced: 1500, premium: 2400 },
    litterOrPads: { basic: 400, balanced: 650, premium: 1000 },
    preventive: { basic: 450, balanced: 700, premium: 950 },
    toysSupplies: { basic: 250, balanced: 450, premium: 800 },
    grooming: 500,
    insurance: 420,
    emergency: 1000,
    initialSetup: '首次接貓回家一次性設備（外出籠、貓砂盆、抓板、水碗與晶片登記等）約 NT$ 3,500 – 6,000。',
  },
  small_dog: {
    label: '小型犬',
    food: { basic: 1000, balanced: 1600, premium: 2500 },
    litterOrPads: { basic: 300, balanced: 500, premium: 800 },
    preventive: { basic: 600, balanced: 850, premium: 1200 },
    toysSupplies: { basic: 300, balanced: 500, premium: 800 },
    grooming: 900,
    insurance: 500,
    emergency: 1200,
    initialSetup: '首次接小型犬回家一次性設備（胸背帶牽繩、睡窩、圍欄、食碗與晶片登記）約 NT$ 4,000 – 7,500。',
  },
  medium_dog: {
    label: '中型犬',
    food: { basic: 1500, balanced: 2400, premium: 3600 },
    litterOrPads: { basic: 250, balanced: 450, premium: 700 },
    preventive: { basic: 750, balanced: 1050, premium: 1450 },
    toysSupplies: { basic: 350, balanced: 550, premium: 900 },
    grooming: 1200,
    insurance: 580,
    emergency: 1500,
    initialSetup: '首次接中型犬回家一次性設備（防暴衝胸背、長牽繩、運輸籠、大睡墊）約 NT$ 5,000 – 9,000。',
  },
  large_dog: {
    label: '大型犬',
    food: { basic: 2400, balanced: 3600, premium: 5200 },
    litterOrPads: { basic: 300, balanced: 500, premium: 800 },
    preventive: { basic: 950, balanced: 1300, premium: 1800 },
    toysSupplies: { basic: 450, balanced: 700, premium: 1100 },
    grooming: 1800,
    insurance: 700,
    emergency: 2000,
    initialSetup: '首次接大型犬回家一次性設備（高強度牽繩、大型運輸籠、關節支撐床墊）約 NT$ 6,500 – 12,000。',
  },
};

const QUESTIONS = [
  {
    key: 'housing',
    label: '1. 目前居住空間類型',
    options: [
      ['studio', '套房／小坪數公寓（無獨立庭院）'],
      ['apt', '一般兩房以上公寓或電梯大樓'],
      ['house', '透天厝或有安全圍籬之大空間'],
    ],
  },
  {
    key: 'time',
    label: '2. 每日可專心陪伴與散步的時間',
    options: [
      ['low', '約 30–60 分鐘（上班族早晚陪伴）'],
      ['mid', '約 1–2 小時（固定早晚外出或互動）'],
      ['high', '2 小時以上（時間彈性或居家辦公）'],
    ],
  },
  {
    key: 'activity',
    label: '3. 偏好的戶外活動頻率',
    options: [
      ['indoor', '喜歡安靜宅在家，偶爾短程散步'],
      ['moderate', '每天固定散步 30–45 分鐘'],
      ['outdoor', '喜歡慢跑、爬山或周末戶外踏青'],
    ],
  },
  {
    key: 'exp',
    label: '4. 過往飼養伴侶動物經驗',
    options: [
      ['first', '新手首次飼養'],
      ['some', '曾協助照顧或家人養過寵物'],
      ['pro', '有多年獨立飼養與照護經驗'],
    ],
  },
  {
    key: 'noise',
    label: '5. 鄰居與家庭對吠叫或毛髮敏感度',
    options: [
      ['strict', '隔音較薄，需要較安靜的環境'],
      ['normal', '一般住宅可接受適度互動聲'],
    ],
  },
];

const DEFAULT_ANSWERS = { housing: 'studio', time: 'low', activity: 'indoor', exp: 'first', noise: 'strict' };

function Toggle({ label, checked, onChange }) {
  return (
    <label className="flex items-center justify-between gap-3 p-2.5 rounded-lg bg-base-200/70 cursor-pointer text-sm">
      <span>{label}</span>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="toggle toggle-sm toggle-primary" />
    </label>
  );
}

export default function AdoptGuide() {
  useDocumentTitle('領養小幫手 — 浪浪回家 Stray Home');
  const [answers, setAnswers] = useState(DEFAULT_ANSWERS);
  const [result, setResult] = useState(() => evaluateMatch(DEFAULT_ANSWERS));
  const [petType, setPetType] = useState('cat');
  const [tier, setTier] = useState('balanced');
  const [insurance, setInsurance] = useState(true);
  const [grooming, setGrooming] = useState(false);
  const [emergency, setEmergency] = useState(true);

  const cfg = BASE_COSTS[petType];
  const items = [
    { name: '主食與營養品（乾糧／罐頭）', monthly: cfg.food[tier] },
    { name: petType === 'cat' ? '貓砂與清潔耗材' : '尿布墊與外出清潔袋', monthly: cfg.litterOrPads[tier] },
    { name: '例行驅蟲、心絲蟲與年度健檢疫苗攤提', monthly: cfg.preventive[tier] },
    { name: '玩具、抓板／牽繩與耗損汰換', monthly: cfg.toysSupplies[tier] },
  ];
  if (grooming) items.push({ name: '定期洗澡美容服務', monthly: cfg.grooming });
  if (insurance) items.push({ name: '寵物醫療保險（月均攤提）', monthly: cfg.insurance });
  if (emergency) items.push({ name: '緊急傷病醫療預備金', monthly: cfg.emergency });
  const monthlyTotal = items.reduce((sum, i) => sum + i.monthly, 0);

  return (
    <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-10">
      <header className="mb-10">
        <p className="text-xs font-medium text-secondary mb-2">領養前評估工具</p>
        <h1 className="font-display text-3xl sm:text-4xl font-bold">領養小幫手：毛孩配對與花費試算</h1>
        <p className="text-sm sm:text-base text-base-content/75 mt-3 max-w-2xl leading-relaxed">
          認養是一份十多年的承諾。先透過生活型態配對與實際開銷試算，了解最適合你的夥伴類型，再前往公立收容所現場與毛孩見面互動。
        </p>
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <section className="lg:col-span-6 surface-card p-6">
          <h2 className="font-display text-xl font-bold mb-1">一、毛孩生活型態配對測驗</h2>
          <p className="text-xs text-base-content/65 mb-5">回答 5 項居家與陪伴條件，取得專屬認養建議。</p>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              setResult(evaluateMatch(answers));
            }}
          >
            {QUESTIONS.map((q) => (
              <div key={q.key}>
                <label htmlFor={`q-${q.key}`} className="block text-sm font-medium mb-1">
                  {q.label}
                </label>
                <select id={`q-${q.key}`} value={answers[q.key]} onChange={(e) => setAnswers((a) => ({ ...a, [q.key]: e.target.value }))} className="select select-bordered select-sm w-full">
                  {q.options.map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
            ))}
            <button type="submit" className="btn btn-primary w-full mt-2">
              計算配對建議
            </button>
          </form>

          <div className="mt-6 pt-5 border-t border-base-content/10">
            <div className="space-y-3">
              <p className="text-xs font-semibold text-secondary">測驗配對結果</p>
              <h3 className="font-display text-lg font-bold">{result.title}</h3>
              <p className="text-sm text-base-content/75 leading-relaxed">{result.desc}</p>
              <p className="text-xs text-base-content/70 bg-base-200 p-3 rounded-lg">{result.ageAdvice}</p>
              <div className="flex flex-wrap gap-2 pt-1">
                <Link to={`/adopt?type=${encodeURIComponent(result.species)}`} className="btn btn-sm btn-primary whitespace-nowrap">
                  查看待領養{result.species}隻
                </Link>
                <Link to="/shelters" className="btn btn-sm btn-outline whitespace-nowrap">
                  尋找附近收容所
                </Link>
              </div>
            </div>
          </div>
        </section>

        <section className="lg:col-span-6 surface-card p-6">
          <h2 className="font-display text-xl font-bold mb-1">二、每月及每年養寵物花費試算</h2>
          <p className="text-xs text-base-content/65 mb-5">依據台灣常見飼料、耗材、預防醫療與保險行情即時計算。</p>
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="calc-pet-type" className="block text-sm font-medium mb-1">
                  毛孩體型／物種
                </label>
                <select id="calc-pet-type" value={petType} onChange={(e) => setPetType(e.target.value)} className="select select-bordered select-sm w-full">
                  <option value="cat">貓咪（成貓／米克斯）</option>
                  <option value="small_dog">小型犬（10 公斤以下）</option>
                  <option value="medium_dog">中型犬（10–23 公斤米克斯）</option>
                  <option value="large_dog">大型犬（23 公斤以上）</option>
                </select>
              </div>
              <div>
                <label htmlFor="calc-tier" className="block text-sm font-medium mb-1">
                  照護等級
                </label>
                <select id="calc-tier" value={tier} onChange={(e) => setTier(e.target.value)} className="select select-bordered select-sm w-full">
                  <option value="basic">精簡務實照護</option>
                  <option value="balanced">均衡營養與預防</option>
                  <option value="premium">高階飲食與全套保養</option>
                </select>
              </div>
            </div>
            <div className="space-y-2 pt-1">
              <Toggle label="納入寵物醫療保險（年約攤提）" checked={insurance} onChange={setInsurance} />
              <Toggle label="納入定期洗護美容" checked={grooming} onChange={setGrooming} />
              <Toggle label="每月提撥緊急醫療預備金" checked={emergency} onChange={setEmergency} />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4 my-6 p-4 rounded-xl bg-base-200">
            <div>
              <p className="text-xs text-base-content/65">預估每月花費</p>
              <p className="text-2xl sm:text-3xl font-bold tabular-nums text-primary mt-1">NT$ {monthlyTotal.toLocaleString('zh-TW')}</p>
            </div>
            <div>
              <p className="text-xs text-base-content/65">預估每年花費</p>
              <p className="text-2xl sm:text-3xl font-bold tabular-nums text-secondary mt-1">NT$ {(monthlyTotal * 12).toLocaleString('zh-TW')}</p>
            </div>
          </div>

          <div className="divide-y divide-base-content/10 text-sm">
            {items.map((i) => (
              <div key={i.name} className="py-2.5 flex items-center justify-between gap-4">
                <span className="text-base-content/80">{i.name}</span>
                <span className="tabular-nums font-medium">NT$ {i.monthly.toLocaleString('zh-TW')} / 月</span>
              </div>
            ))}
          </div>
          <p className="text-xs text-base-content/65 mt-4 pt-3 border-t border-base-content/10 leading-relaxed">{cfg.initialSetup}</p>
        </section>
      </div>
    </main>
  );
}
