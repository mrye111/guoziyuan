import { useRef, useState } from 'react';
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
}

const pageSize = 8;
const clips: Clip[] = biliClips;
const seconds = (duration: string) => duration.split(':').reduce((n, part) => n * 60 + Number(part), 0);
const latestFirst = (a: Clip, b: Clip) => (b.published || '').localeCompare(a.published || '');

// 同一天优先提供能在站内播放的回放，避免跳到更早的 B 站录像。
const lastStream = content.streams.at(-1);
const replay = content.streams.find(item => item.date === lastStream?.date && biliId(item.url)) ?? lastStream;

function pickClips() {
  const byId = new Map(clips.map(item => [biliId(item.url), item]));
  const pins = [...new Set(content.pinnedClips.map(id => id.trim()))]
    .map(id => byId.get(id))
    .filter(item => item !== undefined);
  // 采集数据只精确到日期，同日优先选短片，两个自动席位尽量来自不同作者。
  const recent = [...clips].sort((a, b) => latestFirst(a, b) || seconds(a.duration) - seconds(b.duration));
  const first = pins[0] ?? recent[0];
  if (!first) return [];
  const second = pins[1] ?? recent.find(item => item.author !== first.author) ?? recent.find(item => item.url !== first.url);
  return second ? [first, second] : [first];
}

const highlights = pickClips();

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
  const [failed, setFailed] = useState(false);
  return (
    <PlayButton className="cinema-link" video={item}
      label={'播放切片《' + item.title + '》 · ' + item.author + ' · ' + item.duration}>
      <span className="cinema-cover">
        {near && item.cover && !failed ? (
          <img src={item.cover} referrerPolicy="no-referrer" alt="" loading="lazy" decoding="async" onError={() => setFailed(true)} />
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

function ClipLibrary() {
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
        {clips.length > 0 && <ClipLibrary />}
      </div>
    </section>
  );
}
