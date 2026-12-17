import { useEffect, useMemo, useRef, useState } from 'react';
import biliClips from '../data/bili-clips.json';
import { content, type LiveStatus } from '../data/content';
import { useNearScreen } from '../hooks/useReveal';
import { replayLabel } from '../data/replays';
import { Arrow } from './Nav';
import { biliId, PlayButton, PlayIcon } from './BiliPlayer';
import './cinema.css';

interface Clip {
  title: string;
  author: string;
  duration: string;
  url: string;
  cover?: string;
  published?: string;
  publishedAt?: number;
}

const pageSize = 8;
const refreshInterval = 10 * 60_000;
const seconds = (duration: string) => duration.split(':').reduce((n, part) => n * 60 + Number(part), 0);
const latestFirst = (a: Clip, b: Clip) =>
  (b.published || '').localeCompare(a.published || '') || (b.publishedAt ?? 0) - (a.publishedAt ?? 0);

function readClip(value: unknown): Clip | undefined {
  if (!value || typeof value !== 'object') return;
  const { title, author, duration, url, cover, published, publishedAt } = value as Partial<Clip>;
  if (typeof title !== 'string' || !title.trim() || typeof author !== 'string' || !author.trim()) return;
  if (typeof duration !== 'string' || !/^\d+:[0-5]\d$/.test(duration)) return;
  const length = seconds(duration);
  if (!Number.isSafeInteger(length) || length <= 0) return;
  if (typeof url !== 'string' || typeof cover !== 'string') return;
  const id = biliId(url);
  const canonical = `https://www.bilibili.com/video/${id}`;
  if (!id || url.split(/[?#]/, 1)[0].replace(/\/$/, '') !== canonical) return;
  if (typeof published !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(published)) return;
  const date = Date.parse(published);
  if (!Number.isFinite(date) || !new Date(date).toISOString().startsWith(published)) return;
  if (publishedAt !== undefined && (!Number.isSafeInteger(publishedAt) || publishedAt <= 0
    || publishedAt >= Date.UTC(10000, 0) / 1000)) return;
  try {
    const image = new URL(cover);
    if (image.protocol !== 'https:' || image.username || image.password || image.port
      || !/(^|\.)hdslb\.com$/.test(image.hostname)) return;
    return {
      title: title.trim(), author: author.trim(), duration, published, publishedAt,
      url: canonical, cover: image.href,
    };
  } catch {
    return;
  }
}

function mergeClips(current: Clip[], updates: Clip[]) {
  const byId = new Map(current.map(item => [biliId(item.url), item]));
  for (const item of updates) {
    const id = biliId(item.url);
    const previous = byId.get(id);
    byId.set(id, {
      ...item,
      title: previous?.title ?? item.title,
      publishedAt: item.publishedAt ?? previous?.publishedAt,
    });
  }
  return [...byId.values()];
}

function useClips() {
  const [clips, setClips] = useState<Clip[]>(biliClips);
  useEffect(() => {
    let timer: number;
    let nextRefresh = 0;
    let pending: AbortController | undefined;

    function pause() {
      window.clearTimeout(timer);
      pending?.abort();
      pending = undefined;
    }

    function schedule() {
      pause();
      if (!document.hidden) timer = window.setTimeout(refresh, Math.max(0, nextRefresh - Date.now()));
    }

    async function refresh() {
      const request = new AbortController();
      pending = request;
      const timeout = window.setTimeout(() => request.abort(), 15_000);
      try {
        const response = await fetch('/bili-clips.json', {
          cache: 'no-cache', redirect: 'error', signal: request.signal,
        });
        if (!response.ok || !response.headers.get('Content-Type')?.includes('application/json')) return;
        const data: unknown = await response.json();
        if (request.signal.aborted || !Array.isArray(data)) return;
        const updates = data.map(readClip).filter(item => item !== undefined);
        if (updates.length) setClips(current => mergeClips(current, updates));
      } catch {
        // 首次部署尚无运行时清单或网络中断时，仍然展示已加载的切片。
      } finally {
        window.clearTimeout(timeout);
        if (pending === request) {
          pending = undefined;
          nextRefresh = Date.now() + refreshInterval;
          schedule();
        }
      }
    }

    schedule();
    document.addEventListener('visibilitychange', schedule);
    return () => {
      document.removeEventListener('visibilitychange', schedule);
      pause();
    };
  }, []);
  return clips;
}

// 同一天优先提供能在站内播放的回放，避免跳到更早的 B 站录像。
const lastStream = content.streams.at(-1);
const replay = content.streams.find(item => item.date === lastStream?.date && biliId(item.url)) ?? lastStream;

function pickClips(clips: Clip[]) {
  const byId = new Map(clips.map(item => [biliId(item.url), item]));
  const pins = [...new Set(content.pinnedClips.map(id => id.trim()))]
    .map(id => byId.get(id))
    .filter(item => item !== undefined);
  // 当天有精确发布时间时优先用它。第二席仅在最新候选日期内兼顾不同作者。
  const recent = [...clips].sort((a, b) => latestFirst(a, b) || seconds(a.duration) - seconds(b.duration));
  const first = pins[0] ?? recent[0];
  if (!first) return [];
  const next = recent.find(item => item.url !== first.url);
  const second = pins[1] ?? recent.find(item => item.published === next?.published && item.author !== first.author) ?? next;
  return second ? [first, second] : [first];
}

function Spotlight({ status, image }: { status: LiveStatus | null; image?: string }) {
  const video = status?.isLive ? undefined : replay;
  const title = video ? replayLabel(video) : status?.roomName || '果子的直播间';
  const embedded = video && biliId(video.url);
  const poster = (
    <>
      <img src={image} alt="" decoding="async" />
      <span className="cinema-feature-copy">
        <span className="cinema-feature-meta">
          {video ? (
            <>最近回放 <time dateTime={video.date}>{video.date.replaceAll('-', '.')}</time> {embedded ? 'B 站' : '虎牙'}</>
          ) : (
            status?.isLive ? '虎牙正在直播' : '去虎牙直播间'
          )}
        </span>
        <strong>{title}</strong>
      </span>
      <span className="cinema-feature-action">{embedded ? <PlayIcon /> : <Arrow angle={-45} />}</span>
    </>
  );
  if (video && embedded) {
    return (
      <PlayButton video={video} className="cinema-feature" label={`播放 B 站回放 ${video.date}《${title}》`}>
        {poster}
      </PlayButton>
    );
  }
  return (
    <a className="cinema-feature" href={video?.url ?? content.live.liveUrl} title={title}
      target="_blank" rel="noopener noreferrer">
      {poster}
    </a>
  );
}

function ClipCard({ item, near = true }: { item: Clip; near?: boolean }) {
  const [failedCover, setFailedCover] = useState<string>();
  return (
    <PlayButton className="cinema-link" video={item}
      label={'播放切片《' + item.title + '》 · ' + item.author + ' · ' + item.duration}>
      <span className="cinema-cover">
        {near && item.cover && item.cover !== failedCover ? (
          <img src={item.cover} referrerPolicy="no-referrer" alt="" loading="lazy" decoding="async" onError={() => setFailedCover(item.cover)} />
        ) : (
          <i aria-hidden="true">Guozi</i>
        )}
        <span className="cinema-duration">{item.duration}</span>
        <span className="cinema-open"><PlayIcon/></span>
      </span>
      <span className="cinema-name">{item.title}</span>
      <span className="cinema-byline"><span>{item.author}</span>
        {item.published && <time dateTime={item.published}>{item.published}</time>}
      </span>
    </PlayButton>
  );
}

function ClipLibrary({ clips }: { clips: Clip[] }) {
  const library = useRef<HTMLDetailsElement>(null);
  const [query, setQuery] = useState('');
  const [order, setOrder] = useState('latest');
  const [page, setPage] = useState(0);
  const keywords = query.toLowerCase().trim().split(/\s+/);
  const matches = clips.filter(item => {
    const text = (item.title + ' ' + item.author).toLowerCase();
    return keywords.every(word => text.includes(word));
  });
  matches.sort((a, b) => {
    if (order === 'shortest') return seconds(a.duration) - seconds(b.duration);
    if (order === 'longest') return seconds(b.duration) - seconds(a.duration);
    return latestFirst(a, b);
  });
  const pages = Math.ceil(matches.length / pageSize);
  const current = Math.min(page, Math.max(0, pages - 1));
  const start = current * pageSize;
  const search = (value: string) => { setQuery(value); setPage(0); };
  const changePage = (index: number) => {
    setPage(index);
    if (library.current && library.current.getBoundingClientRect().top < 0) {
      library.current.scrollIntoView({ block: 'start', behavior: 'instant' });
    }
  };

  return (
    <details className="cinema-library" ref={library} onToggle={event => {
      const panel = event.currentTarget;
      const target = panel.open ? panel : panel.closest('section');
      target?.scrollIntoView({ block: 'start' });
    }}>
      <summary>
        <span className="cinema-expand">浏览全部切片</span>
        <span className="cinema-collapse">收起切片</span>
        <Arrow angle={90} />
      </summary>
      <div className="cinema-catalog">
        <header className="cinema-heading">
          <span role="status">
            {query.trim() ? `找到 ${matches.length} 条` : `哔哩哔哩 · ${clips.length} 条切片`}
          </span>
          <div className="cinema-tools">
            <label className="cinema-search">
              <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
                <circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/>
              </svg>
              <input type="search" aria-label="搜索 B 站切片标题或作者" placeholder="搜索标题或 UP 主"
                value={query} onChange={event => search(event.target.value)} />
            </label>
            <select aria-label="切片排序" value={order} onChange={event => { setOrder(event.target.value); setPage(0); }}>
              <option value="latest">最新发布</option>
              <option value="shortest">时长从短到长</option>
              <option value="longest">时长从长到短</option>
            </select>
          </div>
        </header>
        {matches.length ? (
          <div className="cinema-layout" key={current}>
            {matches.slice(start, start + pageSize).map(item => <ClipCard key={item.url} item={item}/>)}
          </div>
        ) : (
          <p className="cinema-empty">没有匹配的切片。<button type="button" onClick={() => search('')}>查看全部</button></p>
        )}
        {pages > 1 && (
          <nav className="cinema-pages" aria-label="切片分页">
            <button type="button" aria-label="上一页切片" disabled={current === 0} onClick={() => changePage(current - 1)}><Arrow angle={180}/></button>
            <label>
              <select aria-label="跳转到切片页码" value={current} onChange={event => changePage(Number(event.target.value))}>
                {Array.from({length: pages}, (_, i) => <option key={i} value={i}>第 {i + 1} 页</option>)}
              </select>
              <span aria-live="polite"> / 共 {pages} 页</span>
            </label>
            <button type="button" aria-label="下一页切片" disabled={current + 1 === pages} onClick={() => changePage(current + 1)}><Arrow/></button>
          </nav>
        )}
      </div>
    </details>
  );
}

export function Clips({ status, poster }: { status: LiveStatus | null; poster: string }) {
  const [section, near] = useNearScreen<HTMLElement>(140);
  const clips = useClips();
  const highlights = useMemo(() => pickClips(clips), [clips]);
  return (
    <section ref={section} id="clips" className="cinema" aria-labelledby="cinema-heading">
      <div className="wrap">
        <header className="cinema-heading">
          <div>
            <p className="cinema-tag"><span>01</span> / &nbsp;ON SCREEN</p>
            <h2 id="cinema-heading">放映厅</h2>
          </div>
          <a href="#calendar">直播日历 <Arrow angle={90} /></a>
        </header>
        <div className="cinema-stage">
          <Spotlight status={status} image={near ? poster : undefined} />
          {highlights.length > 0 && (
            <div className="cinema-picks">
              <h3>高能切片</h3>
              {highlights.map(item => <ClipCard key={item.url} item={item} near={near} />)}
            </div>
          )}
        </div>
        {clips.length > 0 && <ClipLibrary clips={clips} />}
      </div>
    </section>
  );
}
