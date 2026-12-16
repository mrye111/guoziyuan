import { useEffect, useState } from 'react';
import type { LiveStatus } from '../data/content';

const STATUS_URL = `${import.meta.env.BASE_URL}live-status.json`;
const POLL_MS = 120_000;

export function useLiveStatus() {
  const [status, setStatus] = useState<LiveStatus | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    const load = async () => {
      try {
        const response = await fetch(STATUS_URL, { cache: 'no-store', signal: controller.signal });
        if (!response.ok) return;
        const data = await response.json();
        if (typeof data?.isLive === 'boolean') setStatus(data);
      } catch {
        // 暂时离线时保留上一次成功读取的状态。
      }
    };
    load();
    const id = window.setInterval(load, POLL_MS);
    return () => {
      controller.abort();
      window.clearInterval(id);
    };
  }, []);
  return status;
}
