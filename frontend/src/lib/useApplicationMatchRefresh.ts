import { useEffect, useState } from 'react';

const MAX_REFRESHES = 40;
const REFRESH_DELAY_MS = 3000;

/** Observes the existing server workflow. Never starts or retries an AI job. */
export function useApplicationMatchRefresh(
  watching: boolean,
  loading: boolean,
  refresh: () => void,
) {
  const [count, setCount] = useState(0);
  const exhausted = count >= MAX_REFRESHES;

  useEffect(() => {
    if (!watching || loading || exhausted) return;
    let timer: number | undefined;
    const schedule = () => {
      window.clearTimeout(timer);
      if (document.hidden) return;
      timer = window.setTimeout(() => {
        setCount(value => value + 1);
        refresh();
      }, REFRESH_DELAY_MS);
    };
    schedule();
    document.addEventListener('visibilitychange', schedule);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', schedule);
    };
  }, [watching, loading, exhausted, refresh]);

  return { exhausted, reset: () => setCount(0) };
}
