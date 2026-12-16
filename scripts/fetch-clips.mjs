#!/usr/bin/env node
/**
 * 从越过季风的「果子」合集增量同步 B 站切片元数据。仅请求 JSON，不下载封面或视频。
 * 用法：node scripts/fetch-clips.mjs
 */
import { readFile, rename, rm, writeFile } from 'node:fs/promises';
import { setTimeout as pause } from 'node:timers/promises';

const mid = '44883841';
const season = '8904357';
const author = '越过季风';
const pageSize = 30;
const output = new URL('../src/data/bili-clips.json', import.meta.url);
const headers = {
  Referer: `https://space.bilibili.com/${mid}/lists/${season}?type=season`,
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36',
};

async function getData(path) {
  const response = await fetch('https://api.bilibili.com' + path, {
    headers,
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error(`B 站接口 HTTP ${response.status}`);
  const json = await response.json();
  if (json.code !== 0 || !json.data) throw new Error(`B 站接口返回 ${json.code} ${json.message}`);
  return json.data;
}

async function getSeason() {
  const entries = new Map();
  let total;
  for (let number = 1; ; number++) {
    if (number > 1) await pause(400);
    const { page, archives } = await getData(
      `/x/polymer/web-space/seasons_archives_list?mid=${mid}&season_id=${season}&sort_reverse=true&page_num=${number}&page_size=${pageSize}`,
    );
    total ??= page?.total;
    const expected = Math.min(pageSize, total - (number - 1) * pageSize);
    if (!Number.isSafeInteger(total) || total < 1 || page?.total !== total || page.page_num !== number ||
        !Array.isArray(archives) || archives.length !== expected) {
      throw new Error(`合集第 ${number} 页返回不完整`);
    }
    for (const item of archives) {
      if (!/^BV[0-9A-Za-z]{10}$/.test(item.bvid) || !item.title?.trim() || !Number.isInteger(item.duration)) {
        throw new Error(`合集第 ${number} 页缺少视频信息`);
      }
      entries.set(item.bvid, item);
    }
    if (number * pageSize >= total) break;
  }
  if (entries.size !== total) throw new Error('合集分页重复，请稍后重试');
  return entries;
}

function isClip(item) {
  // 合集也收录整场回放及其他主播的作品，沿用原有选片中的「果爷」「果✌」别名。
  return /果子|果爷|果✌|榕江顾果/.test(item.title)
    && !/直播回放|直播录像|直播录播|全程回放|完整回放|完整录播|完整版|全程录播|全程录像/.test(item.title)
    && item.duration > 0 && item.duration < 3600;
}

function normalizeCover(raw) {
  const cover = new URL(raw?.startsWith('//') ? 'https:' + raw : raw);
  if (!['http:', 'https:'].includes(cover.protocol)) throw new Error('封面地址无效');
  cover.protocol = 'https:';
  return cover.href;
}

function asClip(id, item, previous) {
  if (!previous?.published && !(Number.isInteger(item?.pubdate) && item.pubdate > 0)) {
    throw new Error(`${id} 缺少发布日期`);
  }
  const seconds = item?.duration;
  const two = (n) => String(n).padStart(2, '0');
  const clip = {
    title: previous?.title || item.title.trim(),
    duration: previous?.duration || `${two(Math.floor(seconds / 60))}:${two(seconds % 60)}`,
    author: previous?.author || author,
    url: `https://www.bilibili.com/video/${id}`,
    cover: normalizeCover(previous?.cover || item?.pic),
    published: previous?.published || new Date((item.pubdate + 8 * 3600) * 1000).toISOString().slice(0, 10),
  };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clip.published) || !/^\d+:[0-5]\d$/.test(clip.duration)) {
    throw new Error(`${id} 日期或时长格式错误`);
  }
  return clip;
}

async function main() {
  const original = await readFile(output, 'utf8');
  const existing = JSON.parse(original.replace(/^\uFEFF/, ''));
  const seasonClips = await getSeason();
  const clips = new Map();
  // 保留原有选片及人工编辑的标题。仅给缺少元数据的旧条目补查详情。
  for (const clip of existing) {
    const id = clip.url.match(/\/video\/(BV[0-9A-Za-z]{10})(?:[/?#]|$)/)?.[1];
    if (!id) throw new Error(`本地视频链接无效 ${clip.url}`);
    if (clips.has(id)) continue;
    let item = seasonClips.get(id);
    if (!item && (!clip.cover || !clip.published)) {
      await pause(400);
      item = await getData('/x/web-interface/view?bvid=' + id);
      if (item.bvid !== id) throw new Error(`${id} 详情不匹配`);
    }
    clips.set(id, asClip(id, item, clip));
  }
  const before = clips.size;
  for (const [id, item] of seasonClips) {
    if (!clips.has(id) && isClip(item)) clips.set(id, asClip(id, item));
  }

  const sorted = [...clips.values()].sort((a, b) => b.published.localeCompare(a.published));
  const next = JSON.stringify(sorted, null, 2) + '\n';
  if (next !== original) {
    const temp = new URL(`bili-clips.json.${process.pid}.tmp`, output);
    try {
      await writeFile(temp, next, { flag: 'wx' });
      if (await readFile(output, 'utf8') !== original) throw new Error('同步过程中本地切片有变动，请重试');
      await rename(temp, output);
    } finally {
      await rm(temp, { force: true });
    }
  }
  console.log(`合集 ${seasonClips.size} 条，新增 ${clips.size - before} 条，共 ${clips.size} 条切片`);
}

main().catch((error) => {
  console.error('切片同步失败，保留本地文件。', error.message);
  process.exitCode = 1;
});
