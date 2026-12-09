import { useState } from 'react';
import { Link } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import { useDocumentTitle } from '../hooks/useTheme.js';

const RESCUE_STEPS = [
  {
    step: '01',
    title: '現場安全評估與通報紀錄',
    summary: '確認動物有無立即車禍或外傷危險，在安全距離記錄時間、縣市地點、毛色特徵與照片，並可透過本站「通報發現」留下紀錄。',
    actionHref: '/report-found',
    actionLabel: '前往通報發現',
  },
  {
    step: '02',
    title: '掃描晶片與比對走失協尋',
    summary: '協助帶往鄰近動物醫院或通知動保處掃描寵物晶片；同時比對本站「走失協尋」與各縣市動保平台，確認是否為有主走失毛孩。',
    actionHref: '/report-lost',
    actionLabel: '查看或刊登走失',
  },
  {
    step: '03',
    title: '入所收容與 7 天法定公告待認領',
    summary: '進入公立動物之家後，依《動物保護法》公開收容編號、捕獲地點與照片，給予原飼主至少 7 日公告認領期（無晶片者期滿轉為開放認養）。',
    actionHref: '/shelters',
    actionLabel: '查詢全台公立收容所',
  },
  {
    step: '04',
    title: '醫療檢疫、疫苗與絕育評估',
    summary: '收容所獸醫為入所犬貓進行健康檢查、驅蟲、狂犬病與基礎疫苗接種，並安排絕育手術與行為觀察，確保適合進入家庭生活。',
    actionHref: '/stats',
    actionLabel: '查看政府收容統計',
  },
  {
    step: '05',
    title: '現場互動評估與正式領養回家',
    summary: '民眾須親臨公立收容所現場與毛孩互動、完成飼主責任評估與晶片登記轉讓，讓每一隻浪浪在做好準備後正式回家。',
    actionHref: '/adopt',
    actionLabel: '查詢開放認養動物',
  },
];

const POLICY_MILESTONES = [
  {
    year: '1998',
    category: 'law',
    title: '《動物保護法》正式公布施行',
    detail: '台灣首度以專法規範寵物飼主責任、虐待罰則與公立動物收容制度，確立「領養、留置與人道處理」之早期法制架構。',
    impact: '建立各縣市動保主管機關與公立收容所設置依據。',
  },
  {
    year: '2013',
    category: 'practice',
    title: '紀錄片《十二夜》上映引發全民關注',
    detail: '真實呈現公立收容所過去「公告 12 天無人認領即可能面臨安樂死」的困境，帶動超過百萬人次關注流浪動物收容現場與棄養問題。',
    impact: '促使社會共識從末端收容轉向「領養不棄養」與修法訴求。',
  },
  {
    year: '2015',
    category: 'law',
    title: '立法院三讀通過動保法修正案（零撲殺兩年落日條款）',
    detail: '刪除公立動物收容處所「公告逾十二日得宰殺」規定，給予全國各縣市兩年過渡期改善收容設施、醫療資源與認養推廣。',
    impact: '明確設定 2017 年 2 月全面停止非重病安樂死之時程。',
  },
  {
    year: '2017',
    category: 'law',
    title: '2 月 6 日全國公立收容所正式實施「零撲殺政策」',
    detail: '台灣成為亞洲第二個實施公立動物收容所零撲殺的國家，除經獸醫師評估罹患法定傳染病或重病無法治癒者外，不再因收容期滿進行人道撲殺。',
    impact: '收容所轉型為長期照護與認養媒合中心，收容壓力與源頭管理成為新課題。',
  },
  {
    year: '2021–2026',
    category: 'practice',
    title: '源頭減量、精準捕捉、TNVR 與數位資訊公開',
    detail: '推動全面寵物晶片登記、絕育補助、遊蕩犬隻高風險熱區管理，並透過「全國動物收容管理系統」即時公開入所與待認養動物資料，協助民間與政府共同媒合回家機會。',
    impact: '結合開放數據與民間通報平台，提升遺失返還與成功認養率。',
  },
];

const FILTERS = [
  ['all', '全部里程碑'],
  ['law', '法制改革'],
  ['practice', '配套實務'],
];

export default function Timeline() {
  useDocumentTitle('救援流程與零撲殺時間軸 — 浪浪回家 Stray Home');
  const [activeStep, setActiveStep] = useState(0);
  const [filter, setFilter] = useState('all');
  const milestones = POLICY_MILESTONES.filter((m) => filter === 'all' || m.category === filter);

  return (
    <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-10">
      <header className="mb-10">
        <p className="text-xs font-medium text-secondary mb-2">救援流程與政策脈絡</p>
        <h1 className="font-display text-3xl sm:text-4xl font-bold">從路邊發現到回家，以及台灣零撲殺之路</h1>
        <p className="text-base text-base-content/75 mt-3 leading-relaxed max-w-3xl">
          當我們在街上看見一隻迷途犬貓，每一次通報、掃描晶片、公告與領養評估，都在為牠鋪設安全的歸途；而這一切，立基於台灣多年動保立法與零撲殺政策的推進。
        </p>
      </header>

      <section className="mb-14">
        <div className="flex items-center justify-between gap-4 mb-6">
          <h2 className="font-display text-2xl font-bold">一、通報到毛孩回家的五個關鍵階段</h2>
          <div className="flex gap-2">
            <Link to="/report-found" className="btn btn-xs btn-primary whitespace-nowrap">
              通報發現
            </Link>
            <Link to="/adopt" className="btn btn-xs btn-outline whitespace-nowrap">
              瀏覽待認養
            </Link>
          </div>
        </div>
        <div className="space-y-4">
          {RESCUE_STEPS.map((item, idx) => {
            const isActive = idx === activeStep;
            return (
              <div key={item.step} className={`surface-card p-5 transition-colors ${isActive ? 'ring-2 ring-primary/40' : ''}`}>
                <button type="button" onClick={() => setActiveStep(idx)} className="w-full text-left flex items-start justify-between gap-4 cursor-pointer">
                  <div className="flex items-start gap-4">
                    <span className={`tabular-nums text-lg font-bold ${isActive ? 'text-primary' : 'text-base-content/50'}`}>{item.step}</span>
                    <div>
                      <h3 className="font-display text-lg font-bold">{item.title}</h3>
                      <p className="text-sm text-base-content/75 mt-1 leading-relaxed">{item.summary}</p>
                    </div>
                  </div>
                  <Icon name={isActive ? 'chevron-up' : 'chevron-down'} className="w-5 h-5 shrink-0 text-base-content/50 mt-1" />
                </button>
                {isActive && (
                  <div className="mt-4 pt-3 border-t border-base-content/10 flex justify-end">
                    <Link to={item.actionHref} className="btn btn-sm btn-primary whitespace-nowrap">
                      {item.actionLabel}
                    </Link>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      <section className="pt-10 border-t border-base-content/10">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
          <div>
            <h2 className="font-display text-2xl font-bold">二、台灣零撲殺政策發展時間軸</h2>
            <p className="text-sm text-base-content/70 mt-1">點擊里程碑可展開政策背景與對收容現場的影響。</p>
          </div>
          <div className="join border border-base-content/15 rounded-xl bg-base-200 p-1">
            {FILTERS.map(([value, label]) => (
              <button key={value} type="button" onClick={() => setFilter(value)} className={`btn btn-xs join-item ${filter === value ? 'btn-primary' : 'btn-ghost'}`}>
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className="space-y-4">
          {milestones.map((m) => (
            <article key={m.year} className="surface-card p-6">
              <div className="flex flex-wrap items-center gap-3 mb-2">
                <span className="tabular-nums text-sm font-bold text-primary">{m.year}</span>
                <span className="text-xs text-base-content/60">{m.category === 'law' ? '法制改革' : '配套實務'}</span>
              </div>
              <h3 className="font-display text-xl font-bold text-base-content">{m.title}</h3>
              <p className="text-sm text-base-content/80 mt-2 leading-relaxed">{m.detail}</p>
              <p className="text-xs text-secondary font-medium mt-3 pt-3 border-t border-base-content/10">政策影響：{m.impact}</p>
            </article>
          ))}
        </div>
      </section>
    </main>
  );
}
