import { Link, Navigate, useLocation } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import { useDocumentTitle } from '../hooks/useTheme.js';

export default function NotFound() {
  const { pathname, search } = useLocation();
  useDocumentTitle('找不到頁面 — 浪浪回家 Stray Home');

  // 舊版多頁網站的網址（例如 adopt.html?type=犬）自動轉到新網址，舊連結與 QR Code 不會失效
  const legacy = pathname.match(/^\/(?:([a-z-]+)\.html)?$/);
  if (legacy && pathname.endsWith('.html')) {
    const page = legacy[1] === 'index' ? '' : legacy[1];
    return <Navigate to={`/${page}${search}`} replace />;
  }

  return (
    <main className="flex-1 max-w-3xl w-full mx-auto px-4 sm:px-6 py-16 text-center">
      <p className="font-display text-7xl sm:text-8xl font-bold text-primary tabular-nums">404</p>
      <div className="mt-4 inline-flex items-center justify-center w-16 h-16 rounded-full bg-base-200 text-primary">
        <Icon name="dog" className="w-8 h-8" />
      </div>
      <h1 className="font-display text-2xl sm:text-3xl font-bold mt-4">這個頁面走失了</h1>
      <p className="text-sm sm:text-base text-base-content/70 mt-3 leading-relaxed">
        找不到你要的頁面，可能網址打錯，或頁面已經移除。
        <br />
        就像走失的毛孩一樣，我們幫你帶回正確的地方。
      </p>
      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <Link to="/" className="btn btn-primary whitespace-nowrap">
          <Icon name="house" className="w-4 h-4" />
          <span>回到首頁</span>
        </Link>
        <Link to="/adopt" className="btn btn-outline whitespace-nowrap">
          看看待領養毛孩
        </Link>
        <Link to="/reports?source=lost" className="btn btn-ghost whitespace-nowrap">
          走失協尋列表
        </Link>
      </div>
    </main>
  );
}
