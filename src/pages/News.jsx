import { useEffect, useMemo, useRef, useState } from 'react';
import DataTable from 'datatables.net-dt';
import Icon from '../components/Icon.jsx';
import { ErrorAlert } from '../components/ui.jsx';
import { fetchAnimalNews } from '../lib/data.js';
import { t } from '../lib/i18n.js';
import { escapeHtml, formatDateTime } from '../lib/theme.js';
import { useAsync } from '../hooks/useAsync.js';
import { useDocumentTitle } from '../hooks/useTheme.js';

// DataTables 直接操作表格 DOM，所以表格內容用 columns.render 產生，不交給 React 渲染
const COLUMNS = [
  {
    data: 'publishedAt',
    className: 'tabular-nums whitespace-nowrap text-xs text-base-content/75',
    render: (v, type) => (type === 'sort' || type === 'type' ? Date.parse(v) || 0 : escapeHtml(formatDateTime(v))),
  },
  { data: 'mediaTitle', className: 'whitespace-nowrap text-sm font-medium text-secondary', render: (v) => escapeHtml(v) },
  {
    data: 'title',
    className: 'min-w-[260px]',
    render: (v, type, a) =>
      type === 'display'
        ? `<a href="${escapeHtml(a.url)}" target="_blank" rel="noopener noreferrer" class="font-semibold text-base-content hover:text-primary transition-colors">${escapeHtml(a.title)}</a>${
            a.summary ? `<p class="text-xs text-base-content/65 mt-1 line-clamp-2">${escapeHtml(a.summary)}</p>` : ''
          }`
        : `${a.title} ${a.summary}`,
  },
  { data: 'tags', className: 'text-xs text-base-content/70 whitespace-nowrap', render: (v) => escapeHtml((v || []).slice(0, 4).join(' · ') || '動保') },
  {
    data: 'url',
    orderable: false,
    className: 'whitespace-nowrap',
    render: (v) => `<a href="${escapeHtml(v)}" target="_blank" rel="noopener noreferrer" class="btn btn-xs btn-outline">閱讀原文</a>`,
  },
];

export default function News() {
  useDocumentTitle('動保最新消息 — 浪浪回家 Stray Home');
  const news = useAsync(({ forceRefresh }) => fetchAnimalNews({ forceRefresh }));
  const [media, setMedia] = useState('all');
  const hostRef = useRef(null);

  const mediaList = useMemo(
    () => Array.from(new Set((news.data || []).map((a) => a.mediaTitle).filter(Boolean))).sort((a, b) => a.localeCompare(b, 'zh-Hant')),
    [news.data]
  );
  const rows = useMemo(() => (news.data || []).filter((a) => media === 'all' || a.mediaTitle === media), [news.data, media]);

  useEffect(() => {
    const host = hostRef.current;
    if (!news.data || !host) return undefined;
    // 表格由這裡自行建立（DataTables 會在表格外再包一層），React 只負責外層容器
    host.innerHTML = `<table class="display w-full text-left"><thead><tr>${['發布時間', '媒體來源', '新聞標題與摘要', '相關標籤', '連結']
      .map((h) => `<th>${t(h)}</th>`)
      .join('')}</tr></thead></table>`;
    const dt = new DataTable(host.querySelector('table'), {
      data: rows,
      columns: COLUMNS,
      order: [[0, 'desc']],
      pageLength: 15,
      lengthMenu: [10, 15, 25, 50],
      language: {
        search: t('搜尋新聞：'),
        lengthMenu: t('每頁顯示 _MENU_ 則'),
        info: t('顯示第 _START_ 至 _END_ 則，共 _TOTAL_ 則新聞'),
        infoEmpty: t('目前無符合條件之新聞'),
        infoFiltered: t('（從 _MAX_ 則中篩選）'),
        zeroRecords: t('查無符合關鍵字的新聞文章'),
        emptyTable: t('目前無符合條件之新聞'),
        paginate: { first: t('第一頁'), last: t('最後一頁'), next: t('下一頁'), previous: t('上一頁') },
      },
    });
    return () => {
      dt.destroy();
      host.innerHTML = '';
    };
  }, [news.data, rows]);

  return (
    <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-6">
        <div>
          <p className="text-xs font-medium text-secondary mb-1">新文易數即時動保輿情聚合</p>
          <h1 className="font-display text-3xl font-bold">動保最新消息</h1>
          <p className="text-sm text-base-content/70 mt-1">即時抓取台灣媒體動保、認養與流浪動物新聞，支援全文檢索、欄位排序與分頁。資料來源：新文易數 tag.observe.tw</p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <select value={media} onChange={(e) => setMedia(e.target.value)} className="select select-bordered select-sm" aria-label="媒體來源">
            <option value="all">全部媒體</option>
            {mediaList.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
          <button type="button" onClick={() => news.reload(true)} className="btn btn-sm btn-outline whitespace-nowrap">
            <Icon name="refresh-cw" className="w-4 h-4" />
            <span>重新抓取</span>
          </button>
        </div>
      </div>

      <ErrorAlert message={news.error} onRetry={() => news.reload(true)} />

      <div className="surface-card p-4 sm:p-6 overflow-x-auto">
        {news.loading && !news.data && <p className="py-8 text-center text-sm text-base-content/60">正在連線至新文易數 API 載入新聞...</p>}
        <div ref={hostRef}></div>
      </div>
    </main>
  );
}
