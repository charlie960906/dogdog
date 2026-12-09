// 主題（日間 / 黑夜）、共用工具函式、提示訊息與分享
import { t } from './i18n.js';
import { buildAddressQuery } from './geocode.js';

const THEME_STORAGE_KEY = 'strayhome-theme';

export function getSavedTheme() {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'strayhomedark' || saved === 'strayhome') return saved;
  } catch {
    // Ignore storage access errors
  }
  return 'strayhome';
}

export function isDarkTheme() {
  return document.documentElement.getAttribute('data-theme') === 'strayhomedark';
}

export function applyTheme(theme) {
  const target = theme === 'strayhomedark' ? 'strayhomedark' : 'strayhome';
  document.documentElement.setAttribute('data-theme', target);
  document.documentElement.classList.toggle('dark', target === 'strayhomedark');
  try {
    localStorage.setItem(THEME_STORAGE_KEY, target);
  } catch {
    // Ignore storage errors
  }
  window.dispatchEvent(new CustomEvent('strayhome:themechange', { detail: { theme: target, dark: target === 'strayhomedark' } }));
}

export function toggleTheme() {
  applyTheme(isDarkTheme() ? 'strayhome' : 'strayhomedark');
}

export function formatDateTime(isoOrStr) {
  if (!isoOrStr) return '未提供日期';
  const d = new Date(isoOrStr);
  if (Number.isNaN(d.getTime())) return String(isoOrStr);
  return d.toLocaleDateString('zh-TW', { year: 'numeric', month: '2-digit', day: '2-digit' });
}

export function getGoogleMapsNavUrl(lon, lat, queryFallback = '') {
  if (lon !== null && lon !== undefined && lat !== null && lat !== undefined && Number.isFinite(Number(lon)) && Number.isFinite(Number(lat))) {
    return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${lat},${lon}`)}`;
  }
  if (queryFallback) {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(queryFallback)}`;
  }
  return 'https://www.google.com/maps';
}

// 把地址文字交給 Google Maps 規劃路線
export function getAddressNavUrl(address) {
  if (!address) return 'https://www.google.com/maps';
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(address)}`;
}

// 民眾通報導航：通報有經緯度就用經緯度，沒有就用「縣市＋地點」
export function getReportNavUrl(item) {
  if (item.coordsSource === 'gps') return getGoogleMapsNavUrl(item.lon, item.lat);
  return getAddressNavUrl(buildAddressQuery(item.city, item.location));
}

// 右下角提示訊息（daisyUI toast），放在 React 根節點外，任何地方都可以呼叫
export function showToast(message, type = 'success') {
  let container = document.getElementById('strayhome-toast-container');
  if (!container) {
    container = document.createElement('div');
    container.id = 'strayhome-toast-container';
    container.className = 'toast toast-end toast-bottom z-50';
    document.body.appendChild(container);
  }
  const toastEl = document.createElement('div');
  const alertClass = type === 'error' ? 'alert-error' : type === 'info' ? 'alert-info' : 'alert-success';
  toastEl.className = `alert ${alertClass} shadow-lg text-sm`;
  toastEl.textContent = t(message);
  container.appendChild(toastEl);
  setTimeout(() => toastEl.remove(), 3600);
}

// 分享：手機用系統分享選單（可分享到 LINE 等），桌機改為複製連結
export async function shareLink({ title = document.title, text = '', url = window.location.href } = {}) {
  if (navigator.share) {
    try {
      await navigator.share({ title, text, url });
      return;
    } catch (err) {
      if (err && err.name === 'AbortError') return;
    }
  }
  try {
    await navigator.clipboard.writeText(url);
    showToast('已複製連結，可以貼給朋友');
  } catch {
    showToast('請從瀏覽器網址列複製連結', 'info');
  }
}

export function calcDistanceKm(lon1, lat1, lon2, lat2) {
  const toRad = (v) => (v * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

// 給地圖彈出視窗等 HTML 字串使用
export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
