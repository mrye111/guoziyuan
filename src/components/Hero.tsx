import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { content, type LiveStatus } from '../data/content';
import type { PublicGallery } from '../data/gallery';
import { usePrefersReducedMotion } from '../hooks/useReveal';
import { HeroCarousel } from './HeroCarousel';
import { ChromeJewel } from './ChromeJewels';
import { Arrow } from './Nav';
import { Profile } from './Profile';

const glints = [[18, 23], [29, 79], [65, 17], [88, 68], [79, 24], [40, 8], [11, 66], [94, 42], [68, 88], [34, 31]];
const INTRO_KEY = 'guoziyuan.intro.v1';

function firstScene() {
  if ((location.hash && location.hash !== '#top') || window.scrollY > 0) return null;
  try {
    return localStorage.getItem(INTRO_KEY) ? 'brief' : 'full';
  } catch {
    return 'brief';
  }
}

function useEntrance(reduced: boolean) {
  const [scene, setScene] = useState(() => reduced ? null : firstScene());
  useEffect(() => {
    if (!scene) return;
    if (reduced) {
      setScene(null);
      return;
    }
    if (scene === 'full') {
      try {
        localStorage.setItem(INTRO_KEY, 'seen');
      } catch {
        // 开场不依赖可写的浏览器存储。
      }
    }
    const finish = () => setScene(null);
    const interrupt = (event: PointerEvent) => {
      if (event.target instanceof Element && event.target.closest('.skip-intro')) return;
      finish();
    };
    const timer = window.setTimeout(finish, scene === 'full' ? 3000 : 800);
    window.addEventListener('scroll', finish, { passive: true });
    window.addEventListener('keydown', finish);
    window.addEventListener('pointerdown', interrupt);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('scroll', finish);
      window.removeEventListener('keydown', finish);
      window.removeEventListener('pointerdown', interrupt);
    };
  }, [scene, reduced]);
  return { scene, skip: () => setScene(null) };
}

function smoothStep(value: number) {
  const t = Math.max(0, Math.min(1, value));
  return t * t * (3 - 2 * t);
}

// 小卡落在人物介绍旁，银星沿版心左侧滑向页脚。尺寸变化时再测量端点。
function usePageJourney(reduced: boolean) {
  const cover = useRef<HTMLElement>(null);
  const origin = useRef<HTMLDivElement>(null);
  const destination = useRef<HTMLDivElement>(null);
  const star = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const hero = cover.current!;
    const start = origin.current!;
    const end = destination.current!;
    const marker = star.current!;
    const footer = document.querySelector<SVGElement>('.credits .brand svg');
    if (reduced) return;
    let top = 0;
    let height = 1;
    let limit = 1;
    let startX = 0, startY = 0;
    let endX = 0, endY = 0;
    let gutter = 0, ratio = 1;
    let frame = 0;
    let last = -1;
    const update = () => {
      frame = 0;
      const offset = Math.max(0, Math.min(limit, window.scrollY - top));
      const screens = offset / height;
      const progress = smoothStep(screens / .8);
      if (progress !== last) {
        last = progress;
        // 先向左让开三连拍，再沿圆弧落到卡槽，经过时不挡住人脸。
        hero.style.setProperty('--sweep', String(smoothStep(screens / .58)));
        hero.style.setProperty('--travel', String(progress));
        hero.toggleAttribute('data-leaving', progress > .19);
      }

      const depart = smoothStep(screens / .35);
      const dock = smoothStep(1 - (limit - offset) / (height * .42));
      const railY = height * (.48 + .095 * Math.sin(4 * screens));
      const x = (gutter - startX) * depart + (endX - gutter) * dock;
      const y = (railY - startY) * depart + (endY - railY) * dock;
      const size = 1 - (1 - ratio) * depart;
      marker.style.transform = `translate3d(${x}px,${y}px,0) scale(${size}) rotate(${screens * 135}deg)`;
      marker.style.opacity = String((1 - .28 * depart) * (1 - dock));
    };
    const measure = () => {
      const from = start.getBoundingClientRect();
      const to = end.getBoundingClientRect();
      const bounds = hero.getBoundingClientRect();
      top = bounds.top + window.scrollY;
      height = bounds.height;
      limit = Math.max(0, document.documentElement.scrollHeight - innerHeight - top);
      const radius = marker.offsetWidth / 2;
      startX = marker.offsetLeft + radius;
      startY = marker.offsetTop + radius;
      gutter = Math.min(54, bounds.width * .03);
      ratio = Math.min(18, gutter * .65) / Math.max(1, radius);
      const logo = footer?.getBoundingClientRect();
      endX = logo ? logo.left + logo.width / 2 : gutter;
      endY = logo ? logo.top + window.scrollY + logo.height / 2 - limit - top : height;
      start.style.setProperty('--land-x', `${to.left + to.width / 2 - from.left - from.width / 2}px`);
      start.style.setProperty('--land-y', `${to.top + to.height / 2 - from.top - from.height / 2}px`);
      start.style.setProperty('--land-size', String(to.width / from.width));
      update();
    };
    const move = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(hero);
    observer.observe(end);
    observer.observe(end.parentElement!);
    observer.observe(document.body);
    window.addEventListener('scroll', move, { passive: true });
    window.addEventListener('resize', measure);
    measure();
    return () => {
      window.removeEventListener('scroll', move);
      window.removeEventListener('resize', measure);
      observer.disconnect();
      cancelAnimationFrame(frame);
      marker.style.removeProperty('transform');
      marker.style.removeProperty('opacity');
      hero.style.removeProperty('--sweep');
      hero.style.removeProperty('--travel');
      hero.removeAttribute('data-leaving');
    };
  }, [reduced]);
  return { cover, origin, destination, star };
}

export function Hero({ status, gallery }: { status: LiveStatus | null; gallery: PublicGallery }) {
  const reduced = usePrefersReducedMotion();
  const { scene, skip } = useEntrance(reduced);
  const { cover, origin, destination, star } = usePageJourney(reduced);

  function tilt(x: number, y: number) {
    const style = cover.current!.style;
    style.setProperty('--mx', String(x));
    style.setProperty('--my', String(y));
  }

  return (
    <div className="opening">
      <section id="top" className="cover" ref={cover} aria-label="果子园" data-intro={scene}
        onPointerMove={event => {
          if (reduced || event.pointerType === 'touch' || event.buttons) return;
          const box = event.currentTarget.getBoundingClientRect();
          tilt(2 * (event.clientX - box.left) / box.width - 1, 2 * (event.clientY - box.top) / box.height - 1);
        }}
        onPointerLeave={() => tilt(0, 0)}>
        <div className="cover-art">
          <div className="cover-sky" />
          <h1 className="cover-name" aria-label="果子园 Guozi"><span>Guo</span><span>zi</span></h1>
          <div className="cover-orbit" />
          <div className="cover-shadow" />
        </div>
        <HeroCarousel photos={gallery.hero} wink={gallery.wink} origin={origin} />
        <div className="cover-star distant" aria-hidden="true"><ChromeJewel kind="star" /></div>
        <div className="sky-lights" aria-hidden="true">
          <i className="bubble" /><i className="bubble" /><i className="bubble" />
          {glints.map(([left, top], index) => (
            <i key={left} className="glint" style={{ left: `${left}%`, top: `${top}%`, animationDelay: `${-index * .71}s` }} />
          ))}
        </div>
        <a className="cover-status" data-live={status?.isLive} title={status?.roomName}
          href={status?.isLive ? content.live.liveUrl : '#clips'} aria-live="polite">
          {status ? status.isLive ? '正在直播' : <><span>休息中 · </span>看回放</> : '去放映厅'}
          <Arrow angle={status?.isLive ? -45 : 90} />
        </a>
        {scene === 'full' && <button className="skip-intro" type="button" onClick={skip} aria-label="跳过开场动画">跳过 <Arrow /></button>}
      </section>
      <Profile destination={destination} status={status} cover={gallery.hero[0]} film={gallery.film} />
      <div className="journey" ref={star} aria-hidden="true" data-intro={scene}>
        <div className="cover-star"><ChromeJewel kind="star" visibleWithin={cover} /></div>
      </div>
    </div>
  );
}
