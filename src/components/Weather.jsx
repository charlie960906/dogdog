// 天氣資訊：Open-Meteo 免金鑰天氣 API（https://open-meteo.com），不需在網頁放任何 API 金鑰
import { useEffect, useState } from 'react';
import Icon from './Icon.jsx';
import { isEnglish, t } from '../lib/i18n.js';

const cache = new Map();

// WMO 天氣代碼 → 中文說明與 Lucide 圖示
function describeWeather(code) {
  if (code === 0) return { text: '晴朗', icon: 'sun' };
  if (code <= 2) return { text: '晴時多雲', icon: 'cloud-sun' };
  if (code === 3) return { text: '陰天', icon: 'cloud' };
  if (code === 45 || code === 48) return { text: '有霧', icon: 'cloud-fog' };
  if (code >= 51 && code <= 57) return { text: '毛毛雨', icon: 'cloud-drizzle' };
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return { text: '下雨', icon: 'cloud-rain' };
  if (code >= 71 && code <= 77) return { text: '下雪', icon: 'cloud-snow' };
  if (code >= 95) return { text: '雷雨', icon: 'cloud-lightning' };
  return { text: '多雲', icon: 'cloud' };
}

export function fetchWeather(lat, lon) {
  const key = `${lat.toFixed(3)},${lon.toFixed(3)}`;
  if (cache.has(key)) return cache.get(key);
  const url = new URL('https://api.open-meteo.com/v1/forecast');
  url.search = new URLSearchParams({
    latitude: String(lat),
    longitude: String(lon),
    current: 'temperature_2m,apparent_temperature,weather_code,wind_speed_10m',
    daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max',
    timezone: 'Asia/Taipei',
    forecast_days: '3',
  }).toString();
  const promise = fetch(url).then((res) => {
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  });
  cache.set(key, promise);
  promise.catch(() => cache.delete(key));
  return promise;
}

// 依天氣給參訪收容所的小提醒
function getVisitTip(data) {
  const rainToday = data.daily?.precipitation_probability_max?.[0] ?? 0;
  const maxToday = data.daily?.temperature_2m_max?.[0] ?? 0;
  const minToday = data.daily?.temperature_2m_min?.[0] ?? 99;
  if (rainToday >= 60) return '今天降雨機率高，參訪記得帶傘，戶外犬舍互動可能較受限制。';
  if (maxToday >= 32) return '天氣炎熱，與狗狗戶外互動請避開中午時段，也記得補充水分。';
  if (minToday <= 12) return '天氣偏冷，參訪時請注意保暖，也可以詢問收容所是否需要毛毯物資。';
  return '天氣不錯，很適合到收容所與毛孩互動、評估認養！';
}

const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'];
const WEEKDAYS_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function formatDayLabel(dateStr, idx) {
  if (idx === 0) return t('今天');
  if (idx === 1) return t('明天');
  const d = new Date(`${dateStr}T00:00:00`);
  return isEnglish ? WEEKDAYS_EN[d.getDay()] : `週${WEEKDAYS[d.getDay()]}`;
}

export default function Weather({ lat, lon, placeLabel = '', onLoaded }) {
  const [state, setState] = useState({ data: null, error: false });
  const valid = Number.isFinite(lat) && Number.isFinite(lon);

  useEffect(() => {
    if (!valid) return undefined;
    let alive = true;
    fetchWeather(lat, lon).then(
      (data) => alive && setState({ data, error: false }),
      () => alive && setState({ data: null, error: true })
    );
    return () => {
      alive = false;
    };
  }, [lat, lon, valid]);

  useEffect(() => {
    if (state.data || state.error) onLoaded?.();
  }, [state, onLoaded]);

  if (!valid) return <p className="text-xs text-base-content/65">此地點沒有座標，無法查詢天氣。</p>;
  if (state.error) return <p className="text-xs text-base-content/65">天氣資料暫時無法取得，請稍後再試。</p>;
  if (!state.data) {
    return (
      <div className="space-y-3" aria-hidden="true">
        <div className="skeleton-block h-4 w-1/3"></div>
        <div className="skeleton-block h-16 w-full"></div>
      </div>
    );
  }

  const data = state.data;
  const cur = data.current || {};
  const now = describeWeather(cur.weather_code);
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold">參訪天氣</h2>
          {placeLabel && <p className="text-xs text-base-content/60">{placeLabel}</p>}
        </div>
        <div className="flex items-center gap-3">
          <Icon name={now.icon} className="w-9 h-9 text-secondary" />
          <div className="text-right">
            <p className="font-display text-2xl font-bold tabular-nums">{Math.round(cur.temperature_2m)}°C</p>
            <p className="text-xs text-base-content/65">
              {t(now.text)} · <span>體感</span> <span className="tabular-nums">{Math.round(cur.apparent_temperature)}°</span>
            </p>
          </div>
        </div>
      </div>
      <div className="flex gap-2">
        {(data.daily?.time || []).map((date, i) => {
          const w = describeWeather(data.daily.weather_code[i]);
          return (
            <div key={date} className="flex-1 rounded-xl bg-base-200 px-3 py-2.5 text-center">
              <p className="text-xs text-base-content/65">{formatDayLabel(date, i)}</p>
              <Icon name={w.icon} className="w-5 h-5 mx-auto my-1 text-secondary" />
              <p className="text-xs font-semibold tabular-nums">
                {Math.round(data.daily.temperature_2m_min[i])}° / {Math.round(data.daily.temperature_2m_max[i])}°
              </p>
              <p className="text-[11px] text-base-content/60 tabular-nums">☂ {data.daily.precipitation_probability_max[i] ?? 0}%</p>
            </div>
          );
        })}
      </div>
      <p className="text-xs text-base-content/75 leading-relaxed">💡 {t(getVisitTip(data))}</p>
      <p className="text-[11px] text-base-content/50">天氣資料來源：Open-Meteo</p>
    </div>
  );
}
