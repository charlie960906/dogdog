import { useCallback, useEffect, useRef, useState } from 'react';

// 讀取非同步資料：回傳 { data, error, loading, reload(forceRefresh) }
// loader 會收到 { forceRefresh } 參數（對應 data.js 的快取機制）
export function useAsync(loader, deps = []) {
  const [state, setState] = useState({ data: null, error: null, loading: true });
  const seq = useRef(0);

  const run = useCallback((forceRefresh = false) => {
    const id = ++seq.current;
    setState((s) => ({ ...s, error: null, loading: true }));
    Promise.resolve()
      .then(() => loader({ forceRefresh }))
      .then(
        (data) => id === seq.current && setState({ data, error: null, loading: false }),
        (err) => id === seq.current && setState({ data: null, error: err?.message || String(err), loading: false })
      );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  useEffect(() => {
    run(false);
  }, [run]);

  return { ...state, reload: run };
}
