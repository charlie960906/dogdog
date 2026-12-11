// 走失黃金 72 小時倒數：卡片徽章與詳細頁面板
import { useEffect, useState } from 'react';
import Icon from './Icon.jsx';
import { AFTER_PHASE, GOLDEN_MS, PHASES, badgeText, getGolden72Status, missingText, pad, splitHms } from '../lib/golden72.js';

// 全站共用一個每秒計時器，所有倒數元件一起更新
const listeners = new Set();
let timer = null;

function subscribe(fn) {
  listeners.add(fn);
  if (!timer) {
    timer = setInterval(() => {
      const now = Date.now();
      listeners.forEach((l) => l(now));
    }, 1000);
  }
  return () => {
    listeners.delete(fn);
    if (listeners.size === 0) {
      clearInterval(timer);
      timer = null;
    }
  };
}

function useNow(enabled = true) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => (enabled ? subscribe(setNow) : undefined), [enabled]);
  return now;
}

// 卡片用小徽章：黃金期內顯示剩餘小時，過了黃金期顯示灰色狀態
export function Golden72Badge({ item }) {
  const isLost = item?.source === 'lost';
  const now = useNow(isLost);
  const st = getGolden72Status(item, now);
  if (!st) return null;
  const cls = !st.active ? 'g72-badge-expired' : st.urgent ? 'g72-badge-urgent' : '';
  return (
    <span className={`g72-badge ${cls}`} title="走失黃金 72 小時倒數">
      <Icon name="timer" className="w-3.5 h-3.5" />
      <span>{st.active ? badgeText(st.remaining) : missingText(st.start, now)}</span>
    </span>
  );
}

// 詳細頁用倒數面板
export function Golden72Panel({ item }) {
  const isLost = item?.source === 'lost';
  const now = useNow(isLost);
  const st = getGolden72Status(item, now);
  if (!st) return null;
  const { h, m, s } = splitHms(st.remaining);
  const pct = Math.min(100, (st.elapsed / GOLDEN_MS) * 100);
  const current = st.phase < 3 ? PHASES[st.phase] : AFTER_PHASE;

  return (
    <section className={`g72-panel ${st.active ? '' : 'is-expired'}`} aria-labelledby="g72-title">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <h2 id="g72-title" className="font-display text-lg font-bold flex items-center gap-2">
            <Icon name="timer" className="w-5 h-5" />
            <span>走失黃金 72 小時</span>
          </h2>
          <p className="text-xs text-base-content/65 mt-1">走失後的前 72 小時找回機率最高，請把握時間行動。</p>
        </div>
        <span className={`badge ${st.active ? 'badge-warning' : 'badge-ghost'} whitespace-nowrap`}>{st.active ? '倒數中' : missingText(st.start, now)}</span>
      </div>

      {st.active ? (
        <div className="g72-clock" role="timer" aria-live="off">
          <div className="g72-unit">
            <span className="g72-num">{pad(h)}</span>
            <span className="g72-unit-label">時</span>
          </div>
          <span className="g72-sep" aria-hidden="true">
            :
          </span>
          <div className="g72-unit">
            <span className="g72-num">{pad(m)}</span>
            <span className="g72-unit-label">分</span>
          </div>
          <span className="g72-sep" aria-hidden="true">
            :
          </span>
          <div className="g72-unit">
            <span className="g72-num">{pad(s)}</span>
            <span className="g72-unit-label">秒</span>
          </div>
        </div>
      ) : (
        <p className="g72-expired-msg">黃金期已過，但仍有機會找回，請持續協尋。</p>
      )}

      <div className="space-y-1.5">
        <div className="g72-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow={Math.round(pct)} aria-label="黃金 72 小時已經過比例">
          <div className="g72-bar-fill" style={{ width: `${pct}%` }}></div>
        </div>
        <ol className="g72-steps">
          {PHASES.map((p, i) => (
            <li key={p.title} className={`g72-step ${i < st.phase ? 'is-done' : ''} ${i === st.phase ? 'is-current' : ''}`}>
              <span className="g72-step-dot" aria-hidden="true">
                {i + 1}
              </span>
              <span className="g72-step-label">{p.title.split('：')[0]}</span>
            </li>
          ))}
        </ol>
      </div>

      <div className="g72-tips">
        <p className="font-semibold text-sm mb-2">{current.title}</p>
        <ul className="list-disc pl-5 space-y-1 text-sm text-base-content/80 leading-relaxed">
          {current.tips.map((tip) => (
            <li key={tip}>{tip}</li>
          ))}
        </ul>
      </div>
      <p className="text-[11px] text-base-content/55">通報只記錄走失日期，倒數依走失日期當天 00:00 起算，僅供參考。</p>
    </section>
  );
}
