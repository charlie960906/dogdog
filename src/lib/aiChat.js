// AI 智慧問答：瀏覽器直接呼叫 Google Gemini API
// 網站不放任何金鑰，由使用者自己貼上 Gemini API 金鑰；金鑰只存在使用者自己的瀏覽器 localStorage，
// 不會傳到本站或其他地方（只送到 generativelanguage.googleapis.com）。用 fetch 串流（SSE）接收回覆。
import { SITE_CONFIG } from './config.js';
import { fetchShelters } from './data.js';
import { escapeHtml } from './theme.js';
import { isEnglish } from './i18n.js';

const API_BASE = 'https://generativelanguage.googleapis.com/v1beta';
// 依序嘗試的模型：flash 系列速度快、有免費額度。實際使用哪個由金鑰可用的模型清單決定。
const MODEL_CANDIDATES = ['gemini-flash-latest', 'gemini-2.5-flash', 'gemini-2.0-flash'];
const KEY_STORAGE = 'strayhome-gemini-key';
const HISTORY_STORAGE = 'strayhome-ai-history';
export const MAX_HISTORY_MESSAGES = 20; // 只帶最近 20 則對話，避免越聊越貴

export const SUGGESTIONS = ['路上撿到狗狗該怎麼辦？', '我的貓走失了，要怎麼找？', '領養前要準備什麼？', '台北市的收容所在哪裡？'];

const SITE_GUIDE = `
本站頁面（回答時可用 Markdown 連結，例如 [通報發現](/report-found)）：
- / 首頁：最新通報、《十二夜》紀錄片
- /map 探索地圖：通報、走失、收容所位置
- /report-found 通報路上發現的浪浪（填 Google 表單）
- /report-lost 刊登走失寵物（填 Google 表單）
- /reports 民眾通報與走失列表
- /poster 走失協尋 QR Code 海報（從走失詳細頁進入）
- /adopt 政府開放認養的動物
- /adopt-guide 領養小幫手：毛孩配對測驗、養寵物花費試算
- /shelters 全台公立收容所列表與參訪路線規劃
- /shelter 收容所詳細頁（含天氣）
- /stats 政府收容統計；/stats-reports 本站通報統計
- /hotspot 流浪狗熱點分析：YOLO 鏡頭辨識與即時熱區地圖
- /timeline 救援流程與零撲殺政策時間軸
- /news 動保最新消息
- /favorites 我的收藏

救援流程：1 現場安全評估並記錄時間地點特徵照片，可到本站通報 → 2 帶到動物醫院或請動保處掃晶片，比對走失協尋 → 3 入所收容，依《動物保護法》公告至少 7 天待認領 → 4 醫療檢疫、疫苗、絕育評估 → 5 民眾親臨收容所互動評估後領養。
走失協尋：黃金 72 小時內最關鍵；到本站刊登走失、製作協尋海報、聯絡附近收容所與動物醫院、到住家附近張貼。
本站不提供線上認養申請，領養須攜帶身分證件親臨公立收容所。民眾通報的聯絡方式會顯示在通報詳細頁。
`.trim();

let modelPromise = null;
let shelterTextPromise = null;

export function loadHistory() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(HISTORY_STORAGE) || '[]');
    return Array.isArray(saved) ? saved : [];
  } catch {
    return [];
  }
}

export function saveHistory(history) {
  try {
    sessionStorage.setItem(HISTORY_STORAGE, JSON.stringify(history.slice(-MAX_HISTORY_MESSAGES)));
  } catch {
    // Ignore storage errors
  }
}

export function getKey() {
  try {
    return localStorage.getItem(KEY_STORAGE) || '';
  } catch {
    return '';
  }
}

export function setKey(value) {
  modelPromise = null;
  try {
    if (value) localStorage.setItem(KEY_STORAGE, value);
    else localStorage.removeItem(KEY_STORAGE);
  } catch {
    // Ignore storage errors
  }
}

export class GeminiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

async function geminiFetch(path, apiKey, init = {}) {
  const res = await fetch(`${API_BASE}/${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey, ...(init.headers || {}) },
  });
  if (!res.ok) {
    let message = '';
    try {
      message = (await res.json())?.error?.message || '';
    } catch {
      // Ignore parse errors
    }
    throw new GeminiError(res.status, message);
  }
  return res;
}

// 查詢這把金鑰能用的模型，挑第一個候選模型；都沒有就挑任一個 flash 模型
function pickModel(apiKey) {
  if (!modelPromise) {
    modelPromise = geminiFetch('models?pageSize=200', apiKey)
      .then((res) => res.json())
      .then((data) => {
        const names = (data.models || [])
          .filter((m) => (m.supportedGenerationMethods || []).includes('generateContent'))
          .map((m) => String(m.name).replace(/^models\//, ''));
        return (
          MODEL_CANDIDATES.find((c) => names.includes(c)) ||
          names.find((n) => /^gemini-[\d.]+-flash$/.test(n)) ||
          names.find((n) => /flash/.test(n) && !/image|tts|audio|live|embedding/.test(n)) ||
          MODEL_CANDIDATES[1]
        );
      })
      .catch((err) => {
        modelPromise = null;
        throw err;
      });
  }
  return modelPromise;
}

// 讀取 SSE 串流，每收到一段文字就呼叫 onText；回傳結束原因
async function streamGemini(apiKey, model, body, onText) {
  const res = await geminiFetch(`models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`, apiKey, {
    method: 'POST',
    body: JSON.stringify(body),
  });
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let finishReason = '';
  let blockReason = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop();
    for (const line of lines) {
      if (!line.startsWith('data:')) continue;
      let chunk;
      try {
        chunk = JSON.parse(line.slice(5).trim());
      } catch {
        continue;
      }
      if (chunk.promptFeedback?.blockReason) blockReason = chunk.promptFeedback.blockReason;
      const cand = chunk.candidates?.[0];
      if (cand?.finishReason) finishReason = cand.finishReason;
      for (const part of cand?.content?.parts || []) {
        if (part.text && !part.thought) onText(part.text);
      }
    }
  }
  return { finishReason, blockReason };
}

// 收容所資料當作 AI 的背景知識（讀取失敗就略過，不影響問答）
export function preloadShelterText() {
  if (!shelterTextPromise) {
    shelterTextPromise = fetchShelters()
      .then((list) =>
        list
          .map((s) => [s.shelterName, s.city, s.address, s.phone && `電話 ${s.phone}`, s.openTime && `開放 ${s.openTime}`].filter(Boolean).join('｜'))
          .join('\n')
      )
      .catch(() => '');
  }
  return shelterTextPromise;
}

async function buildSystem() {
  const shelters = await preloadShelterText();
  const base = [
    `你是「${SITE_CONFIG.brandName}」網站的 AI 小幫手。本站是${SITE_CONFIG.tagline}。`,
    '你的工作是回答民眾關於流浪動物通報、走失協尋、領養、收容所與動物保護的問題，並引導他們使用本站功能。',
    '回答要簡短、具體、親切，盡量用條列。使用者用什麼語言發問就用什麼語言回答；中文一律用繁體中文。',
    '遇到動物受傷、生命危險時，先提醒聯絡當地動保處或附近動物醫院。不知道或資料裡沒有的事，請直說並建議向收容所或動保處確認，不要編造電話、地址或開放時間。',
    '與動物、寵物、本站無關的問題，禮貌說明你只負責這些主題。',
    '',
    SITE_GUIDE,
    shelters ? `\n全台公立收容所資料（名稱｜縣市｜地址｜電話｜開放時間）：\n${shelters}` : '',
  ].join('\n');
  const pageInfo = `使用者目前在「${document.title}」頁面（${location.pathname || '/'}），介面語言：${isEnglish ? '英文' : '中文'}。`;
  return `${base}\n\n${pageInfo}`;
}

// 送出整段對話，串流回覆；回傳最後的回覆文字
export async function askGemini(apiKey, history, onText) {
  const model = await pickModel(apiKey);
  const contents = history.slice(-MAX_HISTORY_MESSAGES).map((m) => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: m.content }],
  }));

  let reply = '';
  const { finishReason, blockReason } = await streamGemini(
    apiKey,
    model,
    {
      systemInstruction: { parts: [{ text: await buildSystem() }] },
      contents,
      generationConfig: { maxOutputTokens: 8000, temperature: 0.4 },
    },
    (delta) => {
      reply += delta;
      onText(reply);
    }
  );

  if (blockReason || ['SAFETY', 'PROHIBITED_CONTENT', 'BLOCKLIST', 'SPII'].includes(finishReason)) {
    reply = '抱歉，這個問題我無法回答。可以換個方式問，或詢問流浪動物相關的問題。';
  } else if (finishReason === 'MAX_TOKENS') {
    reply += '\n\n（回覆過長被截斷）';
  }
  if (!reply.trim()) reply = '抱歉，我沒有產生回覆，請再問一次。';
  return reply;
}

export function isKeyError(err) {
  return err instanceof GeminiError && (err.status === 401 || (err.status === 400 && /api key/i.test(err.message)));
}

export function errorMessage(err) {
  if (isKeyError(err)) return '金鑰無效或已失效，請重新輸入。';
  if (!(err instanceof GeminiError)) return '連不上 AI 服務，請確認網路連線。';
  if (err.status === 403) return '這把金鑰沒有使用 Gemini API 的權限，請到 Google AI Studio 確認。';
  if (err.status === 429) return '請求太頻繁或免費額度已用完，請稍後再試。';
  if (err.status === 404) return '找不到可用的 Gemini 模型，請稍後再試。';
  return `AI 服務發生錯誤（${err.status}），請稍後再試。`;
}

// 把 AI 回覆轉成安全的 HTML：先跳脫，再處理粗體、連結、換行
// 站內連結（/report-found 或舊版的 report-found.html）加上 data-spa-link，點擊時不整頁重新載入
export function formatReply(text) {
  let html = escapeHtml(text);
  html = html.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  html = html.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (m, label, url) => {
    const legacy = url.match(/^\/?([a-z0-9-]+)\.html((?:[?#][^"'<>]*)?)$/i);
    if (legacy) url = legacy[1] === 'index' ? `/${legacy[2]}` : `/${legacy[1]}${legacy[2]}`;
    if (/^\/[a-z0-9-]*(?:[?#][^"'<>]*)?$/i.test(url)) {
      return `<a href="${url}" data-spa-link class="link link-primary">${label}</a>`;
    }
    if (/^https:\/\/[^"'<>]+$/i.test(url)) {
      return `<a href="${url}" class="link link-primary" target="_blank" rel="noopener noreferrer">${label}</a>`;
    }
    return label;
  });
  html = html.replace(/^#{1,6}\s*(.+)$/gm, '<strong>$1</strong>');
  html = html.replace(/^\s*[-*]\s+/gm, '• ');
  return html.replace(/\n/g, '<br>');
}
