// 全站外框：頁首導覽列、頁尾、回到頂部按鈕
import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import Icon from './Icon.jsx';
import AiChat from './AiChat.jsx';
import { SITE_CONFIG } from '../lib/config.js';
import { isEnglish, toggleLang } from '../lib/i18n.js';
import { toggleTheme } from '../lib/theme.js';
import { useIsDark } from '../hooks/useTheme.js';
import { useFavorites } from '../hooks/useFavorites.js';
import { useSpaLinks } from '../hooks/useSpaLinks.js';

export const NAV_SUBMENU = [
  { href: '/hotspot', label: '流浪狗熱點分析', desc: 'YOLO 鏡頭辨識・即時熱區地圖' },
  { href: '/stats', label: '政府收容統計', desc: '全台入所統計與分布圖表' },
  { href: '/stats-reports', label: '本站通報統計', desc: '發現通報與走失協尋趨勢' },
  { href: '/news', label: '最新消息', desc: '新文易數動保新聞聚合' },
  { href: '/timeline', label: '零撲殺時間軸', desc: '救援流程與政策發展脈絡' },
  { href: '/adopt-guide', label: '領養小幫手', desc: '毛孩配對測驗與花費試算' },
];

const ACTIVE_TOP = 'text-primary font-semibold underline underline-offset-8 decoration-2';
const ACTIVE_ITEM = 'bg-base-200 text-primary font-semibold';

function TopLink({ to, children, also = [] }) {
  const { pathname } = useLocation();
  const active = pathname === to || also.includes(pathname);
  return (
    <Link to={to} className={`whitespace-nowrap shrink-0 py-1 hover:text-primary transition-colors ${active ? ACTIVE_TOP : ''}`}>
      {children}
    </Link>
  );
}

function Header() {
  const { pathname } = useLocation();
  const dark = useIsDark();
  const favorites = useFavorites();
  const [moreOpen, setMoreOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const moreRef = useRef(null);
  const drawerRef = useRef(null);
  const drawerToggleRef = useRef(null);
  const isSubActive = NAV_SUBMENU.some((item) => item.href === pathname);
  const favCount = favorites.length;

  // 換頁時收起選單
  useEffect(() => {
    setMoreOpen(false);
    setDrawerOpen(false);
  }, [pathname]);

  useEffect(() => {
    const onDocClick = (e) => {
      if (moreRef.current && !moreRef.current.contains(e.target)) setMoreOpen(false);
      // 點選單外的地方就收起手機版選單（選單浮在內容上方，不會把頁面往下推）
      if (!drawerRef.current?.contains(e.target) && !drawerToggleRef.current?.contains(e.target)) setDrawerOpen(false);
    };
    document.addEventListener('click', onDocClick);
    return () => document.removeEventListener('click', onDocClick);
  }, []);

  const drawerLink = (to, label) => (
    <NavLink to={to} end className={({ isActive }) => `block px-3 py-2.5 rounded-lg text-sm font-medium hover:bg-base-200 ${isActive ? ACTIVE_ITEM : ''}`}>
      {label}
    </NavLink>
  );

  return (
    <header className={`${pathname === '/poster' ? 'no-print ' : ''}sticky top-0 z-40 border-b border-base-content/10 bg-base-100/95 backdrop-blur-md`}>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
        <Link to="/" className="font-display text-xl font-bold tracking-tight text-base-content whitespace-nowrap shrink-0 hover:text-primary transition-colors">
          {SITE_CONFIG.brandName}
        </Link>

        <nav aria-label="主導覽列" className="hidden lg:flex items-center gap-6 text-sm font-medium text-base-content/80">
          <TopLink to="/">首頁</TopLink>
          <TopLink to="/map">探索地圖</TopLink>
          <TopLink to="/adopt">待領養</TopLink>
          <TopLink to="/shelters" also={['/shelter']}>
            收容所
          </TopLink>
          <div className="relative" ref={moreRef}>
            <button
              type="button"
              aria-expanded={moreOpen}
              onClick={(e) => {
                e.stopPropagation();
                setMoreOpen((v) => !v);
              }}
              className={`inline-flex items-center gap-1 whitespace-nowrap shrink-0 py-1 hover:text-primary transition-colors cursor-pointer ${isSubActive ? ACTIVE_TOP : ''}`}
            >
              <span>統計與資訊</span>
              <Icon name="chevron-down" className="w-4 h-4" />
            </button>
            <div className={`${moreOpen ? '' : 'hidden'} absolute left-0 top-full mt-2 w-64 rounded-xl border border-base-content/10 bg-base-100 shadow-xl p-2 z-50`}>
              {NAV_SUBMENU.map((item) => (
                <Link key={item.href} to={item.href} className={`block rounded-lg px-3 py-2.5 hover:bg-base-200 transition-colors ${pathname === item.href ? ACTIVE_ITEM : ''}`}>
                  <div className="text-sm font-medium text-base-content">{item.label}</div>
                  <div className="text-xs text-base-content/60 mt-0.5">{item.desc}</div>
                </Link>
              ))}
            </div>
          </div>
        </nav>

        <div className="flex items-center gap-2.5 shrink-0">
          <Link to="/favorites" aria-label="我的收藏" title="我的收藏" className={`btn btn-ghost btn-sm btn-square shrink-0 relative ${pathname === '/favorites' ? 'text-primary' : ''}`}>
            <Icon name="heart" className="w-4 h-4" />
            {favCount > 0 && (
              <span className="absolute -top-1 -right-1 min-w-4 h-4 px-1 rounded-full bg-primary text-primary-content text-[10px] leading-4 font-bold tabular-nums">
                {favCount > 99 ? '99+' : favCount}
              </span>
            )}
          </Link>
          <button
            type="button"
            onClick={toggleLang}
            lang={isEnglish ? 'zh-Hant' : 'en'}
            aria-label={isEnglish ? '切換為中文' : 'Switch to English'}
            title={isEnglish ? '切換為中文' : 'Switch to English'}
            className="btn btn-ghost btn-sm shrink-0 px-2 font-semibold"
          >
            <Icon name="languages" className="w-4 h-4" />
            <span>{isEnglish ? '中文' : 'EN'}</span>
          </button>
          <button
            type="button"
            onClick={toggleTheme}
            aria-label="切換深淺色模式"
            aria-pressed={dark}
            title={dark ? '切換為日間模式' : '切換為黑夜模式'}
            className="btn btn-ghost btn-sm btn-square shrink-0"
          >
            <Icon name={dark ? 'sun' : 'moon'} className="w-4 h-4" />
          </button>
          <Link to="/report-found" className="btn btn-primary btn-sm whitespace-nowrap shrink-0 hidden sm:inline-flex">
            通報發現
          </Link>
          <button
            ref={drawerToggleRef}
            type="button"
            onClick={() => setDrawerOpen((v) => !v)}
            aria-label="開啟選單"
            aria-expanded={drawerOpen}
            className="btn btn-ghost btn-sm btn-square lg:hidden shrink-0"
          >
            <Icon name="menu" className="w-5 h-5" />
          </button>
        </div>
      </div>

      <div
        ref={drawerRef}
        className={`${drawerOpen ? '' : 'hidden'} lg:hidden absolute left-0 right-0 top-full z-50 max-h-[calc(100vh-4rem)] overflow-y-auto border-t border-b border-base-content/10 bg-base-100 shadow-xl px-4 py-4 space-y-1`}
      >
        {drawerLink('/', '首頁')}
        {drawerLink('/map', '探索地圖')}
        {drawerLink('/adopt', '政府待領養動物')}
        {drawerLink('/shelters', '全台公立收容所')}
        {drawerLink('/report-found', '通報路上發現')}
        {drawerLink('/report-lost', '刊登走失寵物')}
        {drawerLink('/favorites', '我的收藏')}
        <div className="pt-2 mt-2 border-t border-base-content/10">
          {NAV_SUBMENU.map((item) => (
            <Link key={item.href} to={item.href} className={`block px-3 py-2 rounded-lg text-sm hover:bg-base-200 ${pathname === item.href ? ACTIVE_ITEM : ''}`}>
              {item.label}
            </Link>
          ))}
        </div>
      </div>
    </header>
  );
}

function FooterLink({ to, children }) {
  return (
    <li>
      <Link to={to} className="hover:text-primary transition-colors">
        {children}
      </Link>
    </li>
  );
}

function Footer() {
  const { pathname } = useLocation();
  return (
    <footer className={`${pathname === '/poster' ? 'no-print ' : ''}border-t border-base-content/10 bg-base-200/70 mt-16`}>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-12 pb-6">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-8">
          <div className="md:col-span-1">
            <Link to="/" className="font-display text-xl font-bold text-base-content">
              {SITE_CONFIG.brandName}
            </Link>
            <p className="text-sm text-base-content/70 mt-3 leading-relaxed">串聯民眾發現通報、走失協尋、全台公立動物收容所與動保數據，讓每一隻等待的毛孩都有回家的可能。</p>
          </div>

          <div>
            <h3 className="text-sm font-semibold text-base-content mb-3">通報與協尋</h3>
            <ul className="space-y-2 text-sm text-base-content/75">
              <FooterLink to="/report-found">通報路上發現</FooterLink>
              <FooterLink to="/report-lost">刊登走失寵物</FooterLink>
              <FooterLink to="/map">互動救援地圖</FooterLink>
              <FooterLink to="/hotspot">流浪狗熱點分析</FooterLink>
              <FooterLink to="/stats-reports">本站通報統計</FooterLink>
            </ul>
          </div>

          <div>
            <h3 className="text-sm font-semibold text-base-content mb-3">認養與收容所</h3>
            <ul className="space-y-2 text-sm text-base-content/75">
              <FooterLink to="/adopt">政府開放認養動物</FooterLink>
              <FooterLink to="/shelters">全台公立收容所</FooterLink>
              <FooterLink to="/adopt-guide">領養小幫手與花費試算</FooterLink>
              <FooterLink to="/stats">政府收容統計</FooterLink>
            </ul>
          </div>

          <div>
            <h3 className="text-sm font-semibold text-base-content mb-3">生命教育與訊息</h3>
            <ul className="space-y-2 text-sm text-base-content/75">
              <FooterLink to="/timeline">救援流程與零撲殺時間軸</FooterLink>
              <FooterLink to="/news">動保最新消息</FooterLink>
            </ul>
            <div className="mt-4 text-xs text-base-content/60 space-y-1 leading-relaxed">
              <p>領養請親臨各公立收容所現場評估互動，本平台不設置線上認養申請表。</p>
              <p>民眾通報的聯絡方式由通報人提供並公開顯示，請僅用於協尋聯繫。</p>
            </div>
          </div>
        </div>

        <div className="site-footer-bottom border-t border-base-content/10 mt-10 pt-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-base-content/60">
          <p>{`© ${new Date().getFullYear()} 浪浪回家 Stray Home · 台灣流浪動物資訊平台`}</p>
          <p>資料串接：Google Sheets 公開資料 · 新文易數 tag.observe.tw · Mapbox · Firebase</p>
        </div>
      </div>
    </footer>
  );
}

function BackToTop() {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const update = () => setVisible(window.scrollY > 600);
    window.addEventListener('scroll', update, { passive: true });
    update();
    return () => window.removeEventListener('scroll', update);
  }, []);
  return (
    <button
      type="button"
      onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
      aria-label="回到頂部"
      title="回到頂部"
      className={`back-to-top btn btn-primary btn-circle shadow-lg ${visible ? 'is-visible' : ''}`}
    >
      <Icon name="arrow-up" className="w-5 h-5" />
    </button>
  );
}

// 換頁時捲回頂端（像原本多頁網站一樣）
function ScrollToTop() {
  const { pathname, search } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname, search]);
  return null;
}

export default function Layout() {
  useSpaLinks();
  // 協尋海報頁是要列印的版面，不放聊天按鈕
  const { pathname } = useLocation();
  return (
    <>
      <ScrollToTop />
      <Header />
      <Outlet />
      <Footer />
      <BackToTop />
      {pathname !== '/poster' && <AiChat />}
    </>
  );
}
