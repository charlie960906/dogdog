// AI 智慧問答（右下角浮動聊天視窗）
import { useEffect, useRef, useState } from 'react';
import Icon from './Icon.jsx';
import { t } from '../lib/i18n.js';
import { SUGGESTIONS, askGemini, errorMessage, formatReply, getKey, isKeyError, loadHistory, preloadShelterText, saveHistory, setKey } from '../lib/aiChat.js';

function Bubble({ role, children, html }) {
  const isUser = role === 'user';
  return (
    <div className={`chat ${isUser ? 'chat-end' : 'chat-start'}`}>
      {/* AI 回覆不做字典翻譯 */}
      <div
        data-no-i18n=""
        className={`chat-bubble text-sm leading-relaxed ${isUser ? 'chat-bubble-primary' : 'bg-base-200 text-base-content'}`}
        {...(html !== undefined ? { dangerouslySetInnerHTML: { __html: html } } : { children })}
      />
    </div>
  );
}

export default function AiChat() {
  const [open, setOpen] = useState(false);
  const [hasKey, setHasKey] = useState(() => Boolean(getKey()));
  const [history, setHistory] = useState(loadHistory);
  const [pending, setPending] = useState(null); // 進行中的回覆：{ question, reply, error }
  const [input, setInput] = useState('');
  const [keyInput, setKeyInput] = useState('');
  const messagesRef = useRef(null);
  const inputRef = useRef(null);
  const keyInputRef = useRef(null);
  const busy = Boolean(pending && !pending.error);

  // 開啟時：先在背景載入收容所資料、聚焦輸入框；並讓出回到頂部按鈕的位置
  useEffect(() => {
    document.body.classList.toggle('ai-chat-open', open);
    if (!open) return undefined;
    preloadShelterText();
    const id = setTimeout(() => (hasKey ? inputRef.current : keyInputRef.current)?.focus(), 50);
    const onKey = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    return () => {
      clearTimeout(id);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, hasKey]);

  useEffect(() => () => document.body.classList.remove('ai-chat-open'), []);

  // 有新訊息就捲到最底
  useEffect(() => {
    const el = messagesRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [history, pending, open]);

  const ask = async (question) => {
    const text = question.trim();
    if (!text || busy) return;
    const apiKey = getKey();
    if (!apiKey) {
      setHasKey(false);
      return;
    }
    setInput('');
    if (inputRef.current) inputRef.current.style.height = 'auto';
    const nextHistory = [...history, { role: 'user', content: text }];
    setPending({ question: text, reply: '' });
    try {
      const reply = await askGemini(apiKey, nextHistory, (partial) => setPending({ question: text, reply: partial }));
      const saved = [...nextHistory, { role: 'assistant', content: reply }];
      setHistory(saved);
      saveHistory(saved);
      setPending(null);
    } catch (err) {
      // 失敗的問題不留在對話紀錄，避免下一次送出格式錯誤
      setPending({ question: text, reply: '', error: t(errorMessage(err)) });
      if (isKeyError(err)) {
        setKey('');
        setTimeout(() => {
          setPending(null);
          setHasKey(false);
        }, 1500);
      }
      console.error('[AI 問答]', err);
    }
  };

  const onKeySubmit = (e) => {
    e.preventDefault();
    const value = keyInput.trim();
    if (!value) return;
    setKey(value);
    setKeyInput('');
    setHasKey(true);
  };

  const clearKey = () => {
    setKey('');
    setHasKey(false);
  };

  const resetChat = () => {
    if (busy) return;
    setHistory([]);
    saveHistory([]);
    setPending(null);
  };

  const showSuggestions = history.length === 0 && !pending;

  return (
    <div id="ai-chat">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="ai-chat-fab btn btn-primary btn-circle btn-lg shadow-xl"
        aria-label="開啟 AI 智慧問答"
        title="AI 智慧問答"
        aria-expanded={open}
        aria-controls="ai-chat-panel"
      >
        <Icon name="message-circle" className="w-6 h-6" />
      </button>

      <section id="ai-chat-panel" className={`ai-chat-panel ${open ? '' : 'hidden'} card bg-base-100 border border-base-content/10 shadow-2xl`} role="dialog" aria-label="AI 智慧問答">
        <header className="flex items-center justify-between gap-2 px-4 py-3 border-b border-base-content/10">
          <div className="flex items-center gap-2 min-w-0">
            <Icon name="sparkles" className="w-5 h-5 text-primary shrink-0" />
            <h2 className="font-semibold text-base-content truncate">AI 智慧問答</h2>
          </div>
          <div className="flex items-center gap-1">
            <button type="button" onClick={resetChat} className="btn btn-ghost btn-xs" title="清除對話">
              清除對話
            </button>
            {hasKey && (
              <button type="button" onClick={clearKey} className="btn btn-ghost btn-xs" title="更換金鑰">
                更換金鑰
              </button>
            )}
            <button type="button" onClick={() => setOpen(false)} className="btn btn-ghost btn-sm btn-square" aria-label="關閉">
              <Icon name="x" className="w-4 h-4" />
            </button>
          </div>
        </header>

        {!hasKey ? (
          <form onSubmit={onKeySubmit} className="p-4 space-y-3 overflow-y-auto">
            <p className="text-sm text-base-content/80 leading-relaxed">AI 問答使用 Google 的 Gemini 模型。請貼上你自己的 Gemini API 金鑰後開始使用。</p>
            <input
              ref={keyInputRef}
              type="password"
              autoComplete="off"
              spellCheck="false"
              value={keyInput}
              onChange={(e) => setKeyInput(e.target.value)}
              className="input input-bordered w-full"
              placeholder="AIza..."
              required
            />
            <button type="submit" className="btn btn-primary w-full">
              儲存並開始
            </button>
            <ul className="text-xs text-base-content/60 space-y-1 leading-relaxed list-disc pl-4">
              <li>金鑰只會存在這台裝置的瀏覽器，不會傳給本站，只用來直接連線 Google Gemini。</li>
              <li>使用額度算在金鑰所屬的 Google 帳戶。請勿在公用電腦上儲存金鑰。</li>
              <li>
                金鑰可到{' '}
                <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener noreferrer" className="link link-primary">
                  Google AI Studio
                </a>{' '}
                免費申請。
              </li>
            </ul>
          </form>
        ) : (
          <div className="flex flex-col min-h-0 flex-1">
            <div ref={messagesRef} className="flex-1 min-h-0 overflow-y-auto px-3 py-3" aria-live="polite">
              {history.length === 0 && <Bubble role="assistant">{t('你好！我是浪浪回家的 AI 小幫手，可以問我通報、走失協尋、領養或收容所的問題。')}</Bubble>}
              {history.map((m, i) => (m.role === 'user' ? <Bubble key={i} role="user">{m.content}</Bubble> : <Bubble key={i} role="assistant" html={formatReply(m.content)} />))}
              {pending && (
                <>
                  <Bubble role="user">{pending.question}</Bubble>
                  {pending.error ? (
                    <Bubble role="assistant">
                      <span className="text-error">{pending.error}</span>
                    </Bubble>
                  ) : pending.reply ? (
                    <Bubble role="assistant" html={formatReply(pending.reply)} />
                  ) : (
                    <Bubble role="assistant">
                      <span className="loading loading-dots loading-sm"></span>
                    </Bubble>
                  )}
                </>
              )}
            </div>
            {showSuggestions && (
              <div className="px-3 pb-2 flex flex-wrap gap-1.5">
                {SUGGESTIONS.map((q) => (
                  <button key={q} type="button" onClick={(e) => ask(e.currentTarget.textContent)} className="btn btn-xs btn-outline btn-primary font-normal">
                    {q}
                  </button>
                ))}
              </div>
            )}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                ask(input);
              }}
              className="flex items-end gap-2 p-3 border-t border-base-content/10"
            >
              <textarea
                ref={inputRef}
                rows="1"
                value={input}
                onChange={(e) => {
                  setInput(e.target.value);
                  e.target.style.height = 'auto';
                  e.target.style.height = `${Math.min(e.target.scrollHeight, 112)}px`;
                }}
                onKeyDown={(e) => {
                  // Enter 送出、Shift+Enter 換行（中文輸入法選字中不送出）
                  if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    ask(input);
                  }
                }}
                className="textarea textarea-bordered flex-1 min-h-10 max-h-28 resize-none text-sm"
                placeholder="輸入你的問題…"
                aria-label="輸入你的問題"
              ></textarea>
              <button type="submit" disabled={busy} className="btn btn-primary btn-square" aria-label="送出">
                <Icon name="send" className="w-4 h-4" />
              </button>
            </form>
            <p className="text-[11px] text-base-content/50 px-3 pb-2 -mt-1">AI 回答僅供參考，實際規定請以收容所及動保處公告為準。</p>
          </div>
        )}
      </section>
    </div>
  );
}
