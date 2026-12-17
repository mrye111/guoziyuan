#!/usr/bin/env node
/**
 * 从果子合集和已收录 UP 主的最新公开投稿增量同步 B 站切片。
 * 定时任务使用 CLIPS_OUT 指定独立清单，GitHub 使用 --from-site 归档正式站的最新清单。
 */
import { readFile, rename, rm, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { setTimeout as pause } from 'node:timers/promises';

const mid = '44883841';
const season = '8904357';
const author = '越过季风';
const keywords = ['果子 能心', '姿态 果子', '果子 团播', '果子 AJ'];
const pageSize = 30;
const output = process.env.CLIPS_OUT ? pathToFileURL(process.env.CLIPS_OUT)
  : new URL('../src/data/bili-clips.json', import.meta.url);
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
  if (!['http:', 'https:'].includes(cover.protocol) || !cover.hostname.endsWith('.hdslb.com') ||
      cover.username || cover.password || cover.port) throw new Error('封面地址无效');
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
    author: previous?.author || item?.author || author,
    url: `https://www.bilibili.com/video/${id}`,
    cover: normalizeCover(previous?.cover || item?.pic),
    published: previous?.published || new Date((item.pubdate + 8 * 3600) * 1000).toISOString().slice(0, 10),
  };
  const stamp = previous?.publishedAt ?? item?.pubdate;
  if (Number.isSafeInteger(stamp) && stamp > 0 &&
      new Date((stamp + 8 * 3600) * 1000).toISOString().slice(0, 10) === clip.published) {
    clip.publishedAt = stamp;
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clip.published) || !/^\d+:[0-5]\d$/.test(clip.duration)) {
    throw new Error(`${id} 日期或时长格式错误`);
  }
  return clip;
}

async function collect(since) {
  const { searchClips } = await import('./bili-clip-search.mjs');
  const entries = new Map();
  let completed = 0;
  for (const keyword of keywords) {
    if (keyword !== keywords[0]) await pause(1200);
    try {
      const videos = await searchClips(keyword, headers, since);
      for (const item of videos) entries.set(item.bvid, item);
      completed++;
    } catch (error) {
      console.warn(`搜索「${keyword}」失败：${error.message}`);
      if (error.message.includes('HTTP')) break;
    }
  }
  try {
    const seasonClips = await getSeason();
    for (const [id, item] of seasonClips) if (!entries.has(id)) entries.set(id, item);
    console.log(`合集 ${seasonClips.size} 条，关键词搜索成功 ${completed}/${keywords.length}`);
  } catch (error) {
    if (!completed) throw new Error(`本次未能读取最新投稿和合集：${error.message}`);
    console.warn(`合集暂时无法读取，沿用已收录条目：${error.message}`);
  }
  if (!completed) process.exitCode = 1;
  return entries;
}

async function readSite() {
  const response = await fetch('https://guoziyuan.cn/bili-clips.json', {
    signal: AbortSignal.timeout(15000), redirect: 'error',
  });
  if (!response.ok) throw new Error(`正式站 HTTP ${response.status}`);
  const clips = await response.json();
  if (!Array.isArray(clips) || !clips.length) throw new Error('正式站切片为空');
  return clips;
}

async function main() {
  const original = await readFile(output, 'utf8');
  const existing = JSON.parse(original.replace(/^\uFEFF/, ''));
  const mirror = process.argv.includes('--from-site');
  const latest = Math.max(...existing.map(clip => Date.parse(clip.published + 'T00:00:00+08:00')));
  if (!Number.isFinite(latest)) throw new Error('无法确定增量起点');
  // 往前重叠一天，补录延迟收录的投稿。
  const entries = mirror ? new Map() : await collect(latest / 1000 - 86400);
  const clips = new Map();
  const before = new Set(existing.map(clip => clip.url)).size;
  // 保留原有选片及人工编辑的标题。仅给缺少元数据的旧条目补查详情。
  const source = mirror ? [...existing, ...await readSite()] : existing;
  for (const clip of source) {
    const id = clip.url.match(/^https:\/\/www\.bilibili\.com\/video\/(BV[0-9A-Za-z]{10})(?:[/?#]|$)/)?.[1];
    if (!id || !clip.title?.trim() || !clip.author?.trim()) throw new Error('切片元数据无效');
    const previous = clips.get(id);
    if (previous) {
      if (!previous.publishedAt && clip.publishedAt) {
        clips.set(id, asClip(id, { pubdate: clip.publishedAt }, previous));
      }
      continue;
    }
    let item = entries.get(id);
    if (!item && (!clip.cover || !clip.published)) {
      await pause(400);
      item = await getData('/x/web-interface/view?bvid=' + id);
      if (item.bvid !== id) throw new Error(`${id} 详情不匹配`);
    }
    clips.set(id, asClip(id, item, clip));
  }
  for (const [id, item] of entries) {
    if (!clips.has(id) && isClip(item)) clips.set(id, asClip(id, item));
  }

  const sorted = [...clips.values()].sort((a, b) => b.published.localeCompare(a.published)
    || (b.publishedAt ?? 0) - (a.publishedAt ?? 0));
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
  console.log(`新增 ${clips.size - before} 条，共 ${clips.size} 条切片，最新发布日 ${sorted[0].published}`);
}

main().catch((error) => {
  console.error('切片同步失败，保留本地文件。', error.message);
  process.exitCode = 1;
});
