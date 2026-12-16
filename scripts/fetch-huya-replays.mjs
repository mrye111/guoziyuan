#!/usr/bin/env node
/**
 * 本地同步虎牙公开录像（Node.js 18+）：node scripts/fetch-huya-replays.mjs
 * 虎牙按时间滚动展示，有效的新记录按播放页地址合并至本地历史。
 */
import { existsSync, readFileSync, writeFileSync, renameSync, rmSync } from 'node:fs';
import { setTimeout as pause } from 'node:timers/promises';

const SOURCE = 'https://www.huya.com/video/u/1199666136547?tabName=live&pageIndex=';
const OUT = new URL('../src/data/huya-streams.json', import.meta.url);

async function fetchPage(page) {
  const response = await fetch(SOURCE + page, { signal: AbortSignal.timeout(12000) });
  if (!response.ok) throw new Error('虎牙 HTTP ' + response.status);
  const html = await response.text();
  // 初始化脚本含有函数定义，只解析录像字段，不执行网页代码。
  const total = Number(html.match(/"total":(\d+),"_classname":"HUYAVIDEO\.GetUserPageLiveRecordVideoRsp"/)?.[1]);
  const parts = html.split('{"videoData":{"vid":').slice(1);
  if (!Number.isSafeInteger(total) || total < 1 || !parts.length) {
    throw new Error('第 ' + page + ' 页缺少录像或总数');
  }
  const records = parts.map((part) => {
    const vid = part.match(/^(\d+),/)?.[1];
    const rawTitle = part.match(/"videoTitle":("(?:[^"\\]|\\.)*")/)?.[1];
    // date 是直播分组日期，跨午夜的录像可能在次日才发布。
    const date = part.match(/"date":"(\d{4})-?(\d{2})-?(\d{2})"/)?.slice(1).join('-');
    const title = rawTitle && JSON.parse(rawTitle).trim();
    if (!vid || !title || !date || new Date(date).toISOString().slice(0, 10) !== date) {
      throw new Error('第 ' + page + ' 页录像字段不完整');
    }
    return { date, title, url: 'https://www.huya.com/video/play/' + vid + '.html' };
  });
  return { total, records };
}

async function main() {
  const source = new Map();
  let total;
  for (let page = 1; ; page++) {
    const result = await fetchPage(page);
    total ??= result.total;
    if (total !== result.total) throw new Error('同步过程中录像总数发生变化，请重试');
    for (const item of result.records) {
      if (source.has(item.url)) throw new Error('分页中存在重复录像，请重试');
      source.set(item.url, item);
    }
    if (source.size >= total) break;
    await pause(350);
  }
  if (source.size !== total) throw new Error('获取的录像与虎牙总数不符');

  const old = existsSync(OUT) ? readFileSync(OUT, 'utf8') : '[]';
  const merged = new Map(JSON.parse(old).map(item => [item.url, item]));
  const before = merged.size;
  for (const item of source.values()) merged.set(item.url, item);
  const streams = [...merged.values()].sort((a, b) =>
    a.date.localeCompare(b.date) || a.url.localeCompare(b.url, 'en', { numeric: true })
  );
  const json = JSON.stringify(streams, null, 2) + '\n';
  if (json !== old.replaceAll('\r\n', '\n')) {
    const temp = new URL('huya-streams.' + process.pid + '.tmp', OUT);
    try {
      writeFileSync(temp, json);
      renameSync(temp, OUT);
    } finally {
      rmSync(temp, { force: true });
    }
  }
  console.log('虎牙公开录像 ' + total + ' 条，新增 ' + (merged.size - before) + ' 条，本地共 ' + merged.size + ' 条。');
}

main().catch(error => {
  console.error('虎牙录像同步失败，保留历史文件。', error.message);
  process.exitCode = 1;
});
