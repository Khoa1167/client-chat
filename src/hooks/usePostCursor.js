import { useCallback, useEffect, useRef, useState } from 'react';

export default function usePostCursor(fetchPage, initial = null) {
  const [items, setItems] = useState(initial?.items || []);
  const [cursor, setCursor] = useState(initial?.cursor || null);
  const [loading, setLoading] = useState(!initial);
  const [error, setError] = useState(null);
  const request = useRef(0);
  const busy = useRef(false);
  const load = useCallback(async (next = null, append = false) => {
    if (append && busy.current) return;
    const token = ++request.current;
    busy.current = true;
    setLoading(true);
    setError(null);
    try {
      const page = await fetchPage(next);
      if (token !== request.current) return;
      setItems(previous => {
        const all = append ? [...previous, ...page.items] : page.items;
        return [...new Map(all.map(item => [item._id, item])).values()];
      });
      setCursor(page.nextCursor);
    } catch (err) { if (token === request.current) setError(err); }
    finally { if (token === request.current) { setLoading(false); busy.current = false; } }
  }, [fetchPage]);
  useEffect(() => {
    const timer = setTimeout(() => { if (!initial) load(); }, 0);
    return () => {
      clearTimeout(timer);
      // These refs track requests, not DOM nodes; invalidate late responses on unmount.
      // eslint-disable-next-line react-hooks/exhaustive-deps
      request.current++;
      busy.current = false;
    };
  }, [load, initial]);
  return { items, setItems, cursor, loading, error, reload: () => load(), more: () => load(cursor, true) };
}
