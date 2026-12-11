// 走失黃金 72 小時倒數（計算邏輯）
// 走失通報只有「日期」沒有時間，因此一律從走失日期當天 00:00（本地時間）起算，僅供參考。

export const HOUR = 60 * 60 * 1000;
export const GOLDEN_MS = 72 * HOUR;

// 各階段建議行動（每 24 小時一階段）
export const PHASES = [
  {
    title: '0–24 小時：就近地毯式搜尋',
    tips: [
      '回到走失地點，以 1 公里為半徑來回呼喊名字，帶著牠熟悉的零食、玩具或衣物。',
      '詢問附近鄰居、店家、管理員，並請求調閱監視器畫面。',
      '在家門口放置牠的睡墊或你穿過的衣服，留下熟悉氣味。',
    ],
  },
  {
    title: '24–48 小時：擴散協尋訊息',
    tips: [
      '張貼協尋海報（可用本頁「製作協尋海報」），並在地區社團、社群媒體發布。',
      '致電附近的公立收容所與動物醫院，留下毛孩特徵與聯絡方式。',
      '確認寵物晶片登記資料與手機號碼正確。',
    ],
  },
  {
    title: '48–72 小時：擴大範圍、親自確認',
    tips: [
      '把搜尋範圍擴大到 3 公里，多利用清晨與深夜安靜時段尋找。',
      '親自到收容所確認，公告照片可能與實際樣貌有落差。',
      '回報新的目擊位置，並更新協尋海報。',
    ],
  },
];

export const AFTER_PHASE = {
  title: '黃金期已過：持續協尋',
  tips: [
    '過了黃金期也別放棄，許多毛孩在數週後才被找到。',
    '每週固定到收容所確認、持續更新海報與社群貼文。',
    '留意「通報發現」與地圖上的新通報是否有相似的毛孩。',
  ],
};

// 從通報日期（YYYY/MM/DD 或 YYYY-MM-DD）取得走失起算時間
export function getLostStart(item) {
  const m = String(item?.date || '').match(/(\d{4})\D(\d{1,2})\D(\d{1,2})/);
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 0, 0, 0);
  return Number.isNaN(d.getTime()) ? null : d.getTime();
}

export function getGolden72Status(item, now = Date.now()) {
  if (item?.source !== 'lost') return null;
  const start = getLostStart(item);
  if (start === null || start > now) return null;
  const deadline = start + GOLDEN_MS;
  const elapsed = now - start;
  const remaining = deadline - now;
  return {
    start,
    deadline,
    elapsed,
    remaining,
    active: remaining > 0,
    urgent: remaining > 0 && remaining <= 24 * HOUR,
    phase: remaining > 0 ? Math.min(2, Math.floor(elapsed / (24 * HOUR))) : 3,
  };
}

export function pad(n) {
  return String(n).padStart(2, '0');
}

export function splitHms(ms) {
  const total = Math.max(0, Math.floor(ms / 1000));
  return {
    h: Math.floor(total / 3600),
    m: Math.floor((total % 3600) / 60),
    s: total % 60,
  };
}

// 超過 72 小時：顯示已失蹤天數（從走失日期當天起算）
export function missingText(start, now = Date.now()) {
  const days = Math.max(3, Math.floor((now - start) / (24 * HOUR)));
  return `已失蹤 ${days} 天・請持續搜尋`;
}

export function badgeText(remaining) {
  return `黃金期剩 ${Math.ceil(remaining / HOUR)} 小時`;
}
