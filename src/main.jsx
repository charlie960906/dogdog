// 語言設定要最先載入：英文模式會監看整個頁面並即時翻譯
import './lib/i18n.js';
import 'mapbox-gl/dist/mapbox-gl.css';
import 'datatables.net-dt/css/dataTables.dataTables.min.css';
import './styles/app.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App.jsx';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>
);

// PWA：正式版才註冊 Service Worker（開發模式會干擾熱更新）
if (import.meta.env.PROD && 'serviceWorker' in navigator && window.isSecureContext) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}
