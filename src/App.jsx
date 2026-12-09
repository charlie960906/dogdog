import { lazy, Suspense } from 'react';
import { Route, Routes } from 'react-router-dom';
import Layout from './components/Layout.jsx';
import Home from './pages/Home.jsx';

// 其他頁面按需載入，首頁不必下載地圖 / 圖表套件
const MapPage = lazy(() => import('./pages/MapPage.jsx'));
const Adopt = lazy(() => import('./pages/Adopt.jsx'));
const Reports = lazy(() => import('./pages/Reports.jsx'));
const Pet = lazy(() => import('./pages/Pet.jsx'));
const Shelters = lazy(() => import('./pages/Shelters.jsx'));
const Shelter = lazy(() => import('./pages/Shelter.jsx'));
const Stats = lazy(() => import('./pages/Stats.jsx'));
const StatsReports = lazy(() => import('./pages/StatsReports.jsx'));
const News = lazy(() => import('./pages/News.jsx'));
const Timeline = lazy(() => import('./pages/Timeline.jsx'));
const AdoptGuide = lazy(() => import('./pages/AdoptGuide.jsx'));
const ReportForm = lazy(() => import('./pages/ReportForm.jsx'));
const Favorites = lazy(() => import('./pages/Favorites.jsx'));
const Poster = lazy(() => import('./pages/Poster.jsx'));
const Hotspot = lazy(() => import('./pages/Hotspot.jsx'));
const NotFound = lazy(() => import('./pages/NotFound.jsx'));

function PageFallback() {
  return (
    <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8" aria-busy="true">
      <div className="skeleton-block h-8 w-1/3 mb-3"></div>
      <div className="skeleton-block h-4 w-2/3 mb-8"></div>
      <div className="skeleton-block h-64 w-full"></div>
    </main>
  );
}

export default function App() {
  return (
    <Suspense fallback={<PageFallback />}>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<Home />} />
          <Route path="map" element={<MapPage />} />
          <Route path="adopt" element={<Adopt />} />
          <Route path="reports" element={<Reports />} />
          <Route path="pet" element={<Pet />} />
          <Route path="shelters" element={<Shelters />} />
          <Route path="shelter" element={<Shelter />} />
          <Route path="stats" element={<Stats />} />
          <Route path="stats-reports" element={<StatsReports />} />
          <Route path="news" element={<News />} />
          <Route path="timeline" element={<Timeline />} />
          <Route path="adopt-guide" element={<AdoptGuide />} />
          <Route path="report-found" element={<ReportForm key="found" kind="found" />} />
          <Route path="report-lost" element={<ReportForm key="lost" kind="lost" />} />
          <Route path="favorites" element={<Favorites />} />
          <Route path="hotspot" element={<Hotspot />} />
          <Route path="poster" element={<Poster />} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </Suspense>
  );
}
