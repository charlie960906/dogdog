import { useEffect, useState } from 'react';
import { isDarkTheme } from '../lib/theme.js';

// 目前是否為黑夜模式；切換主題時會自動更新（地圖、圖表用來換配色）
export function useIsDark() {
  const [dark, setDark] = useState(isDarkTheme());
  useEffect(() => {
    const onChange = (e) => setDark(Boolean(e.detail?.dark));
    window.addEventListener('strayhome:themechange', onChange);
    return () => window.removeEventListener('strayhome:themechange', onChange);
  }, []);
  return dark;
}

// 設定分頁標題（英文模式下交給 i18n 翻譯）
export function useDocumentTitle(title) {
  useEffect(() => {
    if (title) document.title = title;
  }, [title]);
}
