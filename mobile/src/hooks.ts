import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';

export type Loaded<T> = {
  data: T | undefined;
  error: any;
  loading: boolean;
  refreshing: boolean;
  reload: () => Promise<void>;
};

/** Loads when the screen is shown, and again each time it comes back into view. */
export function useLoad<T = any>(load: () => Promise<T>, deps: unknown[] = [], everyMs?: number): Loaded<T> {
  const [data, setData] = useState<T>();
  const [error, setError] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const run = useRef(0);

  const fetch = useCallback(async () => {
    const mine = ++run.current;
    try {
      const result = await load();
      if (mine !== run.current) return;
      setData(result);
      setError(null);
    } catch (e) {
      if (mine === run.current) setError(e);
    } finally {
      if (mine === run.current) setLoading(false);
    }
  }, deps);

  useFocusEffect(useCallback(() => {
    fetch();
    if (!everyMs) return undefined;
    const timer = setInterval(fetch, everyMs);
    return () => clearInterval(timer);
  }, [fetch, everyMs]));

  const reload = useCallback(async () => {
    setRefreshing(true);
    await fetch();
    setRefreshing(false);
  }, [fetch]);

  return { data, error, loading, refreshing, reload };
}

export type Page<T> = { content: T[]; page: number; totalPages: number; totalElements: number };

/** A server-paged list: the first page on focus, more as the end of the list is reached. */
export function usePaged<T = any>(load: (params: { page: number; size: number }) => Promise<Page<T>>,
  deps: unknown[] = [], size = 20) {
  const [items, setItems] = useState<T[]>([]);
  const [error, setError] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const next = useRef<number | null>(null);
  const run = useRef(0);
  const busy = useRef(false);

  const first = useCallback(async () => {
    const mine = ++run.current;
    try {
      const page = await load({ page: 0, size });
      if (mine !== run.current) return;
      setItems(page.content);
      next.current = page.totalPages > 1 ? 1 : null;
      setError(null);
    } catch (e) {
      if (mine === run.current) setError(e);
    } finally {
      if (mine === run.current) setLoading(false);
    }
  }, deps);

  useFocusEffect(useCallback(() => { first(); }, [first]));

  const more = useCallback(async () => {
    if (next.current === null || busy.current) return;
    const mine = run.current;
    busy.current = true;
    setLoadingMore(true);
    try {
      const page = await load({ page: next.current, size });
      if (mine !== run.current) return;
      setItems((current) => [...current, ...page.content]);
      next.current = page.page + 1 < page.totalPages ? page.page + 1 : null;
    } catch (e) {
      setError(e);
    } finally {
      busy.current = false;
      setLoadingMore(false);
    }
  }, [first]);

  const reload = useCallback(async () => {
    setRefreshing(true);
    await first();
    setRefreshing(false);
  }, [first]);

  return { items, error, loading, refreshing, loadingMore, reload, more };
}
