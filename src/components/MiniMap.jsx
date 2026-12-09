// 詳細頁用的小地圖：一個點 + 標記
import { useEffect, useRef } from 'react';
import { mapboxgl, useMapbox } from '../hooks/useMapbox.js';

export default function MiniMap({ lon, lat, color = '#1F5E3B', label = '', zoom = 14, className = 'w-full h-56 rounded-xl overflow-hidden border border-base-content/10' }) {
  const containerRef = useRef(null);
  const { mapRef, styleVersion } = useMapbox(containerRef, { center: [lon, lat], zoom });

  useEffect(() => {
    const map = mapRef.current;
    const el = containerRef.current;
    if (!map || !el || styleVersion === 0) return undefined;
    const marker = new mapboxgl.Marker({ color }).setLngLat([lon, lat]).setPopup(new mapboxgl.Popup({ offset: 22 }).setText(label)).addTo(map);
    const ro = new ResizeObserver(() => map.resize());
    ro.observe(el);
    return () => {
      marker.remove();
      ro.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lon, lat, styleVersion > 0]);

  return <div ref={containerRef} className={className}></div>;
}
