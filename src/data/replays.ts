import type { StreamDay } from './content';

export function replayLabel(item: StreamDay) {
  const time = item.title.match(/^20\d{2}\.\d{2}\.\d{2}\s+(\d{1,2})点/);
  if (time) return time[1].padStart(2, '0') + ':00 直播回放';
  return item.title.replace(/^【果子】\d{4}-\d{2}-\d{2}-/, '').replace(/-直播回放弹幕版$/, ' · 弹幕版');
}
