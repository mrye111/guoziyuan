import { useCallback, useEffect, useRef, useState, type MouseEvent, type PointerEvent, type RefObject } from 'react';
import type { Photo } from '../data/content';
import { usePrefersReducedMotion } from '../hooks/useReveal';
import { burstHearts } from '../utils/hearts';
import { Arrow } from './Nav';
import { ChromeJewel } from './ChromeJewels';
import { Signature } from './Signature';

const CHEER_KEY = 'guoziyuan.cheerCount.v2';
const pad = (n: number) => String(n).padStart(2, '0');

function readCheers() {
  try {
    return parseInt(localStorage.getItem(CHEER_KEY) || '0', 10) || 0;
  } catch {
    return 0;
  }
}

// 从小卡的铆钉出发，绕过卡角，末端连接爱心吊环。
const beads = Array.from({ length: 28 }, (_, index) => {
  const t = index / 27;
  const arc = Math.sin(t * Math.PI * .72);
  const bend = Math.sin(Math.min(1, t / .34) * Math.PI * .92);
  return { left: `${-1 + 54 * arc + 25 * t}%`, top: `${-9 * bend + 65 * t * t}%` };
});

interface CarouselProps {
  photos: Photo[];
  wink: Photo;
  origin: RefObject<HTMLDivElement | null>;
}

interface Drag {
  x: number;
  y: number;
  lastX: number;
  time: number;
  velocity: number;
  angle: number;
  width: number;
}

export function HeroCarousel({ photos, wink, origin }: CarouselProps) {
  const card = useRef<HTMLButtonElement>(null);
  const drag = useRef<Drag | null>(null);
  const turn = useRef<Animation | null>(null);
  const dragged = useRef(false);
  const reduced = usePrefersReducedMotion();
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [visible, setVisible] = useState(true);
  const [hovering, setHovering] = useState(false);
  const [cheers, setCheers] = useState(readCheers);
  const [replying, setReplying] = useState(false);
  const total = photos.length;

  const step = useCallback((delta: number, angle = 0, speed = 0) => {
    if (total < 2) return;
    const el = card.current!;
    turn.current?.cancel();
    setReplying(false);
    setIndex(current => (current + delta + total) % total);
    if (reduced) return;
    const duration = 820 - Math.min(240, Math.abs(speed) * 130) - Math.abs(angle) * .65;
    const end = -360 * delta;
    turn.current = el.animate([
      { transform: `rotateY(${angle}deg)` },
      { transform: `rotateY(${-185 * delta}deg)`, offset: .32 },
      { transform: `rotateY(${end - 12 * delta}deg)`, offset: .78, easing: 'ease-out' },
      { transform: `rotateY(${end}deg)` },
    ], { duration, easing: 'cubic-bezier(.23,.52,.24,1)' });
  }, [reduced, total]);

  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting));
    observer.observe(origin.current!);
    return () => observer.disconnect();
  }, [origin]);

  useEffect(() => {
    if (!playing || reduced || hovering || replying || !visible) return;
    const timer = window.setInterval(() => {
      if (!document.hidden && !drag.current) step(1);
    }, 7200);
    return () => clearInterval(timer);
  }, [playing, reduced, hovering, replying, visible, index, step]);

  useEffect(() => {
    if (!replying) return;
    const timer = window.setTimeout(() => setReplying(false), 1050);
    return () => clearTimeout(timer);
  }, [replying, cheers]);

  function beginDrag(event: PointerEvent<HTMLButtonElement>) {
    if (!event.isPrimary || event.button !== 0 || total < 2) return;
    const { clientX: x, clientY: y, timeStamp: time } = event;
    drag.current = { x, y, lastX: x, time, velocity: 0, angle: 0, width: event.currentTarget.offsetWidth };
    dragged.current = false;
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function rotateCard(event: PointerEvent<HTMLButtonElement>) {
    const state = drag.current;
    if (!state || !event.isPrimary) return;
    const dx = event.clientX - state.x;
    const dy = event.clientY - state.y;
    if (!dragged.current && Math.max(Math.abs(dx), Math.abs(dy)) < 7) return;
    dragged.current = true;
    if (!state.angle && Math.abs(dy) > Math.abs(dx)) return;
    const el = event.currentTarget;
    const elapsed = event.timeStamp - state.time;
    if (elapsed > 0) state.velocity = .4 * state.velocity + .6 * (event.clientX - state.lastX) / elapsed;
    state.lastX = event.clientX;
    state.time = event.timeStamp;
    state.angle = Math.max(-175, Math.min(175, dx * 230 / state.width));
    if (reduced) return;
    turn.current?.cancel();
    el.dataset.dragging = '';
    el.style.transform = `rotateY(${state.angle}deg)`;
    el.style.setProperty('--pull', String(state.angle / 175));
    el.style.setProperty('--sway', `${Math.max(-32, Math.min(32, state.velocity * 17))}deg`);
  }

  function release(event: PointerEvent<HTMLButtonElement>) {
    const state = drag.current;
    if (!state || !event.isPrimary) return;
    drag.current = null;
    const el = event.currentTarget;
    delete el.dataset.dragging;
    el.style.removeProperty('transform');
    el.style.removeProperty('--pull');
    el.style.removeProperty('--sway');
    const dx = event.clientX - state.x;
    const velocity = event.timeStamp - state.time < 90 ? state.velocity : 0;
    if (event.type === 'pointerup' && Math.abs(dx) > Math.abs(event.clientY - state.y)
      && (Math.abs(dx) > 32 || (Math.abs(dx) > 12 && Math.abs(velocity) > .55))) {
      dragged.current = true;
      step(-Math.sign(dx), state.angle, velocity);
    } else if (state.angle && !reduced) {
      turn.current = el.animate([{ transform: `rotateY(${state.angle}deg)` }, { transform: 'rotateY(0deg)' }],
        { duration: 380, easing: 'cubic-bezier(.16,.86,.3,1.22)' });
    }
  }

  function cheer(event: MouseEvent<HTMLButtonElement>) {
    if (event.detail && dragged.current) return;
    const box = event.currentTarget.getBoundingClientRect();
    burstHearts(event.clientX || box.x + box.width / 2, event.clientY || box.y + box.height / 2, 9);
    const next = cheers + 1;
    setCheers(next);
    setReplying(true);
    try {
      localStorage.setItem(CHEER_KEY, String(next));
    } catch {
      // 浏览器禁止本地存储时仍可在本次访问中打 Call。
    }
  }

  return (
    <div className="collection" role="region" aria-label="封面写真" aria-roledescription="轮播">
      <div ref={origin} className="card-route">
        <div className="card-flight">
          <div className="card-tilt">
            <button className="photocard" ref={card} data-wink={replying} type="button"
              aria-label={`给果子打 Call，${photos[index].caption}`} title="点击小卡打 Call，左右滑动切换写真"
              onClick={cheer}
              onKeyDown={event => {
                if (event.key === 'ArrowLeft') step(-1);
                if (event.key === 'ArrowRight') step(1);
              }}
              onPointerEnter={event => setHovering(event.pointerType === 'mouse')}
              onPointerLeave={() => setHovering(false)}
              onPointerDown={beginDrag} onPointerMove={rotateCard}
              onPointerCancel={release} onPointerUp={release} onLostPointerCapture={release}>
              <span className="card-back"><Signature /></span>
              <span className="card-glass">
                <span className="card-portrait">
                  {photos.map((photo, i) => {
                    const distance = Math.abs(i - index);
                    if (Math.min(distance, total - distance) > 1) return null;
                    return <img key={photo.src} src={index === i ? photo.src : photo.thumbSrc}
                      alt={photo.caption} draggable={false} decoding="async"
                      aria-hidden={index !== i} fetchPriority={index === i ? 'high' : 'low'} />;
                  })}
                  <img className="card-wink" src={wink.src} alt={wink.caption} draggable={false}
                    decoding="async" fetchPriority="low" aria-hidden="true" />
                </span>
                <Signature />
                <span className="card-cheer" aria-live="polite">
                  <svg key={cheers} width="18" height="18" viewBox="0 0 24 24" fill={cheers ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
                    <path d="M12 21C9 18 2 14 2 8a5.4 5.4 0 0 1 10-3 5.4 5.4 0 0 1 10 3c0 6-7 10-10 13Z"/>
                  </svg>
                  {cheers || '打 Call'}
                </span>
                <span className="card-shine" />
                <span className="card-rivet" />
              </span>
              <span className="card-chain" aria-hidden="true">
                {beads.map((position, i) => <i key={i} style={position} />)}
                <span className="card-charm"><ChromeJewel kind="heart" /></span>
              </span>
            </button>
          </div>
        </div>
      </div>
      {total > 1 && <div className="collection-controls">
        <button aria-label="上一张封面" onClick={() => step(-1)}><Arrow angle={180} /></button>
        <span aria-live="polite" aria-atomic="true">{pad(index + 1)} <i>/</i> {pad(total)}</span>
        <button aria-label="下一张封面" onClick={() => step(1)}><Arrow /></button>
        {!reduced && <button aria-label={playing ? '暂停轮播' : '自动轮播'} onClick={() => setPlaying(!playing)}>
          <svg viewBox="0 0 16 16" width="14" height="14" fill="currentColor" aria-hidden="true"><path d={playing ? 'M4 2h2.5v12H4zM10 2h2.5v12H10z' : 'M4 2L14 8 4 14Z'} /></svg>
        </button>}
      </div>}
    </div>
  );
}
