import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';

// 地圖彈出視窗等「用 HTML 字串產生」的站內連結（以 / 開頭），點擊時改用 React Router 換頁，不整頁重新載入
export function useSpaLinks() {
  const navigate = useNavigate();
  useEffect(() => {
    const onClick = (e) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = e.target.closest?.('a[data-spa-link]');
      if (!a) return;
      const href = a.getAttribute('href');
      if (!href || !href.startsWith('/')) return;
      e.preventDefault();
      navigate(href);
    };
    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, [navigate]);
}
