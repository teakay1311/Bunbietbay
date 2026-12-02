import { useEffect } from 'react';

const REFRESH_INTERVAL_MS = 30_000;

export function useRemoteRefresh(enabled: boolean, refresh: () => Promise<void>) {
  useEffect(() => {
    if (!enabled) return;

    let running = false;
    const update = async () => {
      if (running || document.visibilityState !== 'visible' || !navigator.onLine) return;

      running = true;
      try {
        await refresh();
      } catch (error) {
        console.warn('Không thể cập nhật dữ liệu đồng bộ.', error);
      } finally {
        running = false;
      }
    };

    const timer = window.setInterval(update, REFRESH_INTERVAL_MS);
    window.addEventListener('focus', update);
    window.addEventListener('online', update);
    document.addEventListener('visibilitychange', update);

    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', update);
      window.removeEventListener('online', update);
      document.removeEventListener('visibilitychange', update);
    };
  }, [enabled, refresh]);
}
