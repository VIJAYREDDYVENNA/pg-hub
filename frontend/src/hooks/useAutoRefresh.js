import { useEffect, useRef } from 'react';

/** Re-reads the screen's data now and then, so a payment confirmed elsewhere shows up without a reload. */
export default function useAutoRefresh(reloads, ms = 20000) {
  const latest = useRef(reloads);
  latest.current = reloads;
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === 'visible') latest.current.forEach((reload) => reload(true));
    };
    const timer = setInterval(refresh, ms);
    window.addEventListener('focus', refresh);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', refresh);
    };
  }, [ms]);
}
