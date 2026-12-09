import { useEffect, useRef, useState } from 'react';
import mapboxgl from 'mapbox-gl';
import { MAPBOX_CONFIG } from '../lib/config.js';
import { isDarkTheme } from '../lib/theme.js';

export { mapboxgl };

// 建立 Mapbox 地圖並跟著日間 / 黑夜主題換底圖。
// 回傳 { mapRef, styleVersion }：每次底圖（style）載入完成 styleVersion 就 +1，
// 自訂圖層（熱區、熱力圖）要依 styleVersion 重新加上去。
export function useMapbox(containerRef, { center = MAPBOX_CONFIG.defaultCenter, zoom = MAPBOX_CONFIG.defaultZoom, enabled = true, styles = MAPBOX_CONFIG.styles, ...mapOptions } = {}) {
  const mapRef = useRef(null);
  const [styleVersion, setStyleVersion] = useState(0);

  useEffect(() => {
    if (!enabled || !containerRef.current || mapRef.current) return undefined;
    mapboxgl.accessToken = MAPBOX_CONFIG.accessToken;
    const map = new mapboxgl.Map({
      container: containerRef.current,
      style: isDarkTheme() ? styles.dark : styles.light,
      center,
      zoom,
      ...mapOptions,
    });
    map.addControl(new mapboxgl.NavigationControl(), 'top-right');
    map.on('style.load', () => setStyleVersion((v) => v + 1));
    mapRef.current = map;

    const onTheme = (e) => map.setStyle(e.detail.dark ? styles.dark : styles.light);
    window.addEventListener('strayhome:themechange', onTheme);
    return () => {
      window.removeEventListener('strayhome:themechange', onTheme);
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled]);

  return { mapRef, styleVersion };
}
