import { useEffect, useState } from 'react';
import { getFavorites } from '../lib/favorites.js';

// 我的收藏清單；任何地方新增/移除收藏（包含其他分頁）都會同步更新
export function useFavorites() {
  const [list, setList] = useState(getFavorites);
  useEffect(() => {
    const refresh = () => setList(getFavorites());
    const onStorage = (e) => {
      if (e.key === 'strayhome-favorites') refresh();
    };
    window.addEventListener('strayhome:favoriteschange', refresh);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('strayhome:favoriteschange', refresh);
      window.removeEventListener('storage', onStorage);
    };
  }, []);
  return list;
}
