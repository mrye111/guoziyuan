import { useRef, useState, type PointerEvent } from 'react';
import { timeline, type Moment } from '../data/timeline';
import type { DiaryPhoto } from '../data/content';
import { useNearScreen, usePrefersReducedMotion } from '../hooks/useReveal';
import { PlayButton, PlayIcon } from './BiliPlayer';
import { Arrow } from './Nav';
import './timeline.css';

const chapters = timeline.map(chapter => ({
  ...chapter,
  year: chapter.month.slice(0, 4),
  number: chapter.month.slice(5),
}));

function EventLink({ month, moment }: { month: string; moment: Moment }) {
  const date = `${month}-${String(moment.day).padStart(2, '0')}`;
  const embedded = moment.id.startsWith('BV');
  const label = `${date}，${moment.title}，${embedded ? '播放 B 站' : '打开虎牙'}${moment.source}`;
  const content = (
    <>
      <time dateTime={date}>{date.slice(5).replace('-', '.')}</time>
      <span className="moment-dot" />
      <span className="moment-text">
        <strong>{moment.title}</strong>
        <span>{embedded ? 'B 站' : '虎牙'} · {moment.source}</span>
      </span>
      {embedded ? <PlayIcon /> : <Arrow angle={-45} />}
    </>
  );
  if (embedded) {
    const video = { title: moment.title, url: `https://www.bilibili.com/video/${moment.id}` };
    return <PlayButton className="moment-link" video={video} label={label}>{content}</PlayButton>;
  }
  return (
    <a className="moment-link" href={`https://www.huya.com/video/play/${moment.id}.html`}
      aria-label={label} target="_blank" rel="noopener noreferrer">
      {content}
    </a>
  );
}

function Leaf({ index, near, photo }: { index: number; near: boolean; photo?: DiaryPhoto }) {
  return (
    <>
      <img decoding="async" draggable={false} src={near ? photo?.src : undefined}
        style={{ objectPosition: photo?.objectPosition }} alt={photo?.caption ?? ''} />
      <span className="leaf-date">{chapters[index].number}</span>
      {photo?.source && <span className="leaf-source">封面出处 <Arrow angle={-45} /></span>}
    </>
  );
}

export function Timeline({ onCalendar, covers }: {
  onCalendar: (month: string) => void;
  covers: Record<string, DiaryPhoto>;
}) {
  const [section, near] = useNearScreen<HTMLElement>();
  const [page, setPage] = useState({ current: chapters.length - 1, previous: -1 });
  const { current, previous } = page;
  const chapter = chapters[current];
  const cover = covers[chapter.month];
  const reduced = usePrefersReducedMotion();
  const start = useRef<{ x: number; y: number } | null>(null);
  const swiped = useRef(false);

  function select(index: number) {
    if (index < 0 || index >= chapters.length || index === current) return;
    setPage({ current: index, previous: reduced ? -1 : current });
  }

  function move(event: PointerEvent<HTMLAnchorElement>) {
    if (!start.current || !event.isPrimary) return;
    const offset = event.clientX - start.current.x;
    if (Math.abs(offset) > 8) swiped.current = true;
    if (reduced) return;
    const ratio = Math.max(-1, Math.min(1, offset / event.currentTarget.offsetWidth));
    event.currentTarget.style.setProperty('--lift', `${Math.abs(ratio) * 55}deg`);
  }

  function release(event: PointerEvent<HTMLAnchorElement>) {
    if (!start.current || !event.isPrimary) return;
    const dx = event.clientX - start.current.x;
    const dy = event.clientY - start.current.y;
    start.current = null;
    event.currentTarget.style.removeProperty('--lift');
    if (event.type === 'pointerup' && Math.abs(dx) > Math.max(32, Math.abs(dy))) {
      swiped.current = true;
      select(current - Math.sign(dx));
    }
  }

  return (
    <section id="timeline" ref={section} className="timeline" aria-labelledby="timeline-heading"
      onKeyDown={event => {
        if (event.altKey || event.metaKey || event.ctrlKey || (event.target as Element).closest('.time-log')) return;
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
        event.preventDefault();
        const next = current + (event.key === 'ArrowRight' ? 1 : -1);
        const months = event.currentTarget.querySelectorAll<HTMLButtonElement>('.month-track button');
        if (months[next]) {
          select(next);
          months[next].focus();
          months[next].scrollIntoView({ block: 'nearest', behavior: 'instant' });
        }
      }}>
      <div className="wrap">
        <header className="timeline-head chapter-title">
          <div>
            <p className="kicker"><b>03</b> / TIMELINE</p>
            <h2 id="timeline-heading">时光轴</h2>
          </div>
          <div className="month-picker">
            <span>{chapter.year}</span>
            <div className="month-track" role="group" aria-label="按月查看">
              {chapters.map((item, index) => (
                <button type="button" key={item.month} aria-label={`${item.year} 年 ${Number(item.number)} 月`}
                  aria-pressed={index === current} onClick={() => select(index)}>
                  {Number(item.number)} 月
                </button>
              ))}
            </div>
          </div>
        </header>
        <div className="timeline-main chapter-scene">
          <div className="time-stage">
            <button type="button" className="month-prev" aria-label="时光轴上个月" disabled={current === 0}
              onClick={() => select(current - 1)}><Arrow angle={180} /></button>
            <div className="time-book">
              <div className="book-rings" aria-hidden="true">
                {Array.from({ length: 8 }, (_, i) => <i key={i} />)}
              </div>
              <a className="time-leaf" draggable={false} href={cover?.source?.url} target="_blank"
                aria-label={cover?.source ? `打开 ${chapter.month} 月封面出处` : undefined} rel="noopener noreferrer"
                onPointerDown={event => {
                  if (event.button !== 0 || !event.isPrimary) return;
                  swiped.current = false;
                  start.current = { x: event.clientX, y: event.clientY };
                  event.currentTarget.setPointerCapture(event.pointerId);
                }}
                onPointerMove={move} onPointerUp={release} onPointerCancel={release} onLostPointerCapture={release}
                onClick={event => { if (event.detail && swiped.current) event.preventDefault(); }}>
                <Leaf index={current} near={near} photo={cover} />
              </a>
              {previous >= 0 && !reduced && (
                <div key={`${previous}-${current}`} aria-hidden="true"
                  className={`time-leaf turning ${current < previous ? 'rewind' : ''}`}
                  onAnimationEnd={() => setPage({ current, previous: -1 })}>
                  <Leaf index={previous} near={near} photo={covers[chapters[previous].month]} />
                </div>
              )}
            </div>
            <button type="button" className="month-next" aria-label="时光轴下个月" disabled={current === chapters.length - 1}
              onClick={() => select(current + 1)}><Arrow /></button>
          </div>
          <div className="time-log">
            <ol key={chapter.month} aria-label={`${chapter.month} 的直播和投稿`}>
              {chapter.moments.map(moment => (
                <li key={moment.id}><EventLink month={chapter.month} moment={moment} /></li>
              ))}
            </ol>
            <a className="month-archive" href="#calendar" onClick={() => onCalendar(chapter.month)}>
              查看 {Number(chapter.number)} 月直播日历 <Arrow angle={90} />
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}
