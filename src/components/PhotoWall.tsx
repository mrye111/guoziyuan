import { useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent, type RefObject } from 'react';
import { content } from '../data/content';
import { useNearScreen, usePrefersReducedMotion, useReveal } from '../hooks/useReveal';
import './PhotoDiary.css';

const photos = content.photos;
const total = photos.length;
const idx = (p: number) => ((p % total) + total) % total;
const pad = (n: number) => String(n).padStart(2, '0');
// 只绘制镜头前的七张，越过两端时循环取图。
const count = Math.min(total, 7);
const slots = Array.from({ length: count }, (_, i) => i - Math.floor(count / 2));

function frameTime(second: number) {
  const time = Math.floor(second);
  const minutes = pad(Math.floor(time / 60) % 60);
  const hours = Math.floor(time / 3600);
  return `${hours ? `${hours}:` : ''}${minutes}:${pad(time % 60)}`;
}

function loadThumb(image: HTMLImageElement) {
  const { thumb, grid } = image.dataset;
  if (!thumb || image.hasAttribute('src')) return;
  // 480 px 缩略图中横图最小高度为 270，竖图最小宽度为 246。
  const dense = image.clientWidth * devicePixelRatio > 246 || image.clientHeight * devicePixelRatio > 270;
  image.src = grid && dense ? grid : thumb;
}

function fallbackThumb(image: HTMLImageElement, src: string) {
  const current = image.getAttribute('src');
  if (current === src) return;
  const { thumb, grid } = image.dataset;
  image.src = current === grid && thumb ? thumb : src;
}

function projection(distance: number): CSSProperties {
  const depth = Math.abs(distance);
  // 远处的画框多留一点横向间距，补偿透视投影的收缩。
  const x = distance * (115 + Math.max(0, depth - 1) * 10);
  return {
    transform: `translate3d(${x}%, ${depth * 2}%, calc(var(--print) * ${-.31 * depth ** 2}))
      rotateY(${-distance * 20}deg) rotateZ(${distance * 3.5}deg)`,
    opacity: Math.min(1 - depth * .12, Math.max(0, 3 - depth)),
    '--blur': `${depth * .48}px`,
  } as CSSProperties;
}

// 缩略图按画面主体裁切，展开时从同一位置过渡到完整画幅。
function zoomFrames(thumb: HTMLElement, image: HTMLElement, focusX = 50) {
  const from = thumb.getBoundingClientRect();
  const to = image.getBoundingClientRect();
  const x = from.left + from.width / 2 - to.left - to.width / 2;
  const y = from.top + from.height / 2 - to.top - to.height / 2;
  const scale = Math.max(from.width / to.width, from.height / to.height);
  const overflowX = Math.max(0, to.width - from.width / scale);
  const left = overflowX * focusX / 100;
  const right = overflowX - left;
  const offsetX = x + (right - left) * scale / 2;
  const insetY = Math.max(0, (to.height - from.height / scale) / 2);
  return [
    { transform: `translate(${offsetX}px, ${y}px) scale(${scale})`, clipPath: `inset(${insetY}px ${right}px ${insetY}px ${left}px round 14px)` },
    { transform: 'none', clipPath: 'inset(0px 0px round 0px)' },
  ];
}

function Arrow({ back = false }) {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
      <path d={back ? 'M21 12H3m7-7-7 7 7 7' : 'M3 12h18m-7-7 7 7-7 7'} />
    </svg>
  );
}

function PhotoCaption({ index, full = false }: { index: number; full?: boolean }) {
  const photo = photos[index];
  const source = full ? photo.source : undefined;
  return (
    <div className="diary-caption" aria-live="polite" aria-atomic="true">
      <span className="diary-count">{pad(index + 1)} <i>/</i> {pad(total)}</span>
      <p>{photo.caption}</p>
      {source && (
        <a className="diary-source" href={source.url} target="_blank" rel="noopener noreferrer" title={source.title}>
          <time dateTime={source.date}>{source.date}</time>
          <span>
            {source.kind === '投稿' ? '虎牙投稿' : '虎牙回放'}
            {source.second != null && ` ${frameTime(source.second)}`} <span aria-hidden="true">↗</span>
          </span>
        </a>
      )}
    </div>
  );
}

type Point = { x: number; y: number };

function ViewerPhoto({ index, stage, advance }: {
  index: number;
  stage: RefObject<HTMLDivElement | null>;
  advance: (delta: number) => void;
}) {
  const photo = photos[index];
  const image = useRef<HTMLImageElement>(null);
  const view = useRef({ x: 0, y: 0, scale: 1 });
  const pointers = useRef(new Map<number, Point>());
  const swipe = useRef<number | null>(null);
  const [scale, setScale] = useState(1);
  const [pixelEdge, setPixelEdge] = useState(0);
  const [screenSrc, setScreenSrc] = useState<string>();
  const [fallback, setFallback] = useState<string>();
  const [quality, setQuality] = useState<'auto' | 'loading' | '8K'>('auto');
  const [error, setError] = useState('');
  const ultra = quality !== 'auto';
  const src = ultra ? photo.ultraSrc : fallback || screenSrc;

  // 升档期间保留已加载的清晰预览，不回到总览的小缩略图。
  function keepPreview() {
    const current = image.current!;
    if (current.naturalWidth) current.style.backgroundImage = `url("${current.currentSrc}")`;
  }

  useLayoutEffect(() => {
    if (ultra || fallback || screenSrc !== photo.src || pixelEdge * scale <= 1600) return;
    // 手势停稳再升至 4K，当前照片缩回或旋转屏幕时沿用已选清晰度。
    const timer = window.setTimeout(() => {
      if (stage.current?.closest('dialog[data-closing]')) return;
      keepPreview();
      setScreenSrc(photo.fullSrc);
    }, 180);
    return () => clearTimeout(timer);
  }, [pixelEdge, scale, screenSrc, fallback, ultra, photo, stage]);

  // 保持鼠标或双指中心下的像素位置。平移不触发 React 重绘。
  function zoom(value: number, focus?: Point, dx = 0, dy = 0) {
    const frame = stage.current!;
    const box = frame.getBoundingClientRect();
    const previous = view.current;
    const next = Math.min(12, Math.max(1, value));
    const ratio = next / previous.scale;
    const anchorX = focus ? focus.x - box.left : frame.clientWidth / 2;
    const anchorY = focus ? focus.y - box.top : frame.clientHeight / 2;
    const x = Math.min(0, Math.max(frame.clientWidth * (1 - next), (previous.x - anchorX) * ratio + anchorX + dx));
    const y = Math.min(0, Math.max(frame.clientHeight * (1 - next), (previous.y - anchorY) * ratio + anchorY + dy));
    view.current = { x, y, scale: next };
    image.current!.style.transform = `translate(${x}px, ${y}px) scale(${next})`;
    if (previous.scale !== next) setScale(next);
  }

  useLayoutEffect(() => {
    const frame = stage.current!;
    const element = image.current!;
    const modal = frame.closest('dialog')!;
    const resize = () => {
      const edge = Math.max(frame.clientWidth, frame.clientHeight) * devicePixelRatio;
      if (!edge) return;
      setPixelEdge(edge);
      setScreenSrc(current => current ?? (edge > 1600 ? photo.fullSrc : photo.src));
      zoom(view.current.scale);
    };
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      zoom(view.current.scale * Math.exp(-event.deltaY * .002), event);
    };
    const key = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key === '+' || event.key === '=') zoom(view.current.scale * 2);
      else if (event.key === '-') zoom(view.current.scale / 2);
      else if (event.key === '0') zoom(1);
      else return;
      event.preventDefault();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(frame);
    window.addEventListener('resize', resize);
    frame.addEventListener('wheel', wheel, { passive: false });
    modal.addEventListener('keydown', key);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', resize);
      frame.removeEventListener('wheel', wheel);
      modal.removeEventListener('keydown', key);
      element.removeAttribute('src');
      element.style.removeProperty('background-image');
    };
  }, [photo]);

  const move = (event: PointerEvent<HTMLDivElement>) => {
    const contacts = pointers.current;
    const from = contacts.get(event.pointerId);
    if (!from) return;
    const dx = event.clientX - from.x;
    const dy = event.clientY - from.y;
    if (contacts.size === 2) {
      const other = [...contacts.values()].find(point => point !== from)!;
      const before = Math.hypot(from.x - other.x, from.y - other.y);
      const after = Math.hypot(event.clientX - other.x, event.clientY - other.y);
      const center = { x: (from.x + other.x) / 2, y: (from.y + other.y) / 2 };
      zoom(view.current.scale * after / Math.max(1, before), center, dx / 2, dy / 2);
    } else if (view.current.scale > 1) {
      zoom(view.current.scale, from, dx, dy);
    }
    contacts.set(event.pointerId, { x: event.clientX, y: event.clientY });
  };

  return (
    <>
      <div className="diary-tools" role="group" aria-label="照片清晰度和缩放">
        <button className="diary-ultra" type="button" aria-pressed={ultra} aria-busy={quality === 'loading'}
          aria-label={ultra ? '退出 8K 超分' : '查看 8K 超分图'}
          title={ultra ? '退出 8K 超分' : '由原素材超分放大至长边 7680 像素'}
          onClick={() => {
            if (!ultra) keepPreview();
            setError('');
            setQuality(ultra ? 'auto' : 'loading');
            if (ultra) zoom(1);
            else if (view.current.scale === 1) zoom(2);
          }}>8K 超分</button>
        <button type="button" aria-label="缩小" aria-disabled={scale === 1} onClick={() => zoom(scale / 2)}>−</button>
        <button type="button" className="diary-reset" aria-label="还原照片" onClick={() => zoom(1)}>
          {Number(scale.toFixed(1))}×
        </button>
        <button type="button" aria-label="放大" aria-disabled={scale === 12} onClick={() => zoom(scale * 2)}>+</button>
      </div>
      <span className="diary-notice" role="status">{quality === 'loading' ? '正在加载 8K 超分图…' : error}</span>
      <div className="diary-stage" ref={stage} data-zoomed={scale > 1}
        onDoubleClick={event => zoom(scale > 1 ? 1 : 2, event.nativeEvent)}
        onPointerDown={event => {
          if (event.button !== 0 || pointers.current.size >= 2) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
          swipe.current = pointers.current.size === 1 && scale === 1 ? event.clientX : null;
        }}
        onPointerMove={move}
        onPointerCancel={event => { pointers.current.delete(event.pointerId); swipe.current = null; }}
        onPointerUp={event => {
          pointers.current.delete(event.pointerId);
          if (swipe.current === null) return;
          const delta = swipe.current - event.clientX;
          swipe.current = null;
          if (Math.abs(delta) > 40) advance(Math.sign(delta));
        }}>
        <img ref={image} draggable={false} fetchPriority="high" decoding="async" src={src} alt={photo.caption}
          onLoad={event => {
            const element = event.currentTarget;
            stage.current!.style.setProperty('--ratio', String(element.naturalWidth / element.naturalHeight));
            if (ultra) setQuality('8K');
            else element.style.removeProperty('background-image');
          }}
          onError={() => {
            if (ultra) {
              setQuality('auto');
              zoom(1);
              setError('8K 超分图加载失败，已恢复预览');
            } else if (src !== photo.thumbSrc) {
              setFallback(src === photo.fullSrc ? photo.src : photo.thumbSrc);
              setError('高清图加载失败，已显示预览');
            } else {
              setError('照片加载失败');
            }
          }} />
      </div>
    </>
  );
}

export function PhotoWall() {
  const [section, near] = useNearScreen<HTMLElement>();
  const heading = useReveal<HTMLDivElement>();
  const reduced = usePrefersReducedMotion();
  const dialog = useRef<HTMLDialogElement>(null);
  const fullImage = useRef<HTMLDivElement>(null);
  const gridView = useRef<HTMLDivElement>(null);
  const current = useRef<HTMLButtonElement>(null);
  const frame = useRef(0);
  const target = useRef(0);
  const [showFull, setShowFull] = useState(false);
  const [grid, setGrid] = useState(false);
  const [position, setPosition] = useState(0);
  const center = Math.round(position);
  const active = idx(center);
  const press = useRef<{ start: number; x: number; lastX: number; time: number; speed: number; step: number } | null>(null);
  const dragged = useRef(false);

  useLayoutEffect(() => () => cancelAnimationFrame(frame.current), []);

  useLayoutEffect(() => {
    if (!grid) return;
    const images = gridView.current!.querySelectorAll('img');
    if (!('IntersectionObserver' in window)) {
      images.forEach(loadThumb);
      return;
    }
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        loadThumb(entry.target as HTMLImageElement);
        observer.unobserve(entry.target);
      }
    }, { rootMargin: '280px 0px' });
    images.forEach(image => observer.observe(image));
    return () => observer.disconnect();
  }, [grid]);

  const select = (next: number, animate = true) => {
    cancelAnimationFrame(frame.current);
    target.current = next;
    if (reduced || !animate || showFull || position === next) {
      setPosition(next);
      return;
    }
    const start = performance.now();
    const duration = 380 + Math.min(3, Math.abs(next - position)) * 90;
    const settle = (now: number) => {
      const progress = Math.min(1, Math.max(0, (now - start) / duration));
      setPosition(next + (position - next) * (1 - progress) ** 3);
      if (progress < 1) frame.current = requestAnimationFrame(settle);
    };
    frame.current = requestAnimationFrame(settle);
  };
  const advance = (delta: number) => {
    if (!dialog.current?.hasAttribute('data-closing')) select(target.current + delta);
  };
  const open = (index: number) => {
    select(index, false);
    setShowFull(true);
  };
  useLayoutEffect(() => {
    const image = fullImage.current;
    const thumb = current.current;
    const modal = dialog.current!;
    if (!thumb) return;
    if (!image) {
      if (document.activeElement?.classList.contains('diary-print')) thumb.focus({ preventScroll: true });
      return;
    }
    const preview = thumb.querySelector('img')!;
    loadThumb(preview);
    const detail = image.querySelector('img')!;
    const showPreview = () => {
      image.style.setProperty('--preview', `url("${preview.currentSrc || preview.src}")`);
      if (preview.naturalWidth && !detail.naturalWidth) {
        image.style.setProperty('--ratio', String(preview.naturalWidth / preview.naturalHeight));
      }
    };
    showPreview();
    if (!preview.naturalWidth) preview.addEventListener('load', showPreview, { once: true });
    if (modal.open) {
      // 从带出处的照片翻到旧照片，原链接卸载后将焦点留在查看器。
      if (!modal.contains(document.activeElement)) modal.querySelector('button')?.focus({ preventScroll: true });
    } else {
      modal.showModal();
      if (!reduced) image.animate(zoomFrames(thumb, image, photos[active].source?.focusX), {
        duration: 430, easing: 'cubic-bezier(.2,.75,.2,1)',
      });
    }
    return () => preview.removeEventListener('load', showPreview);
  }, [active, showFull, reduced]);

  const close = () => {
    const modal = dialog.current!;
    const thumb = current.current;
    const image = fullImage.current;
    if (modal.hasAttribute('data-closing')) return;
    if (grid) thumb?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    if (reduced || !image || !thumb) {
      modal.close();
      return;
    }
    modal.dataset.closing = '';
    image.getAnimations().forEach(animation => animation.finish());
    const zoom = image.animate(zoomFrames(thumb, image, photos[active].source?.focusX), {
      direction: 'reverse', duration: 340, easing: 'ease-in-out', fill: 'forwards',
    });
    zoom.onfinish = () => modal.close();
  };

  const dragStart = (event: PointerEvent<HTMLDivElement>) => {
    if (!event.isPrimary || event.button !== 0) return;
    dragged.current = false;
    const step = event.currentTarget.firstElementChild!.clientWidth * .88;
    press.current = { start: position, x: event.clientX, lastX: event.clientX, time: event.timeStamp, speed: 0, step };
  };

  const drag = (event: PointerEvent<HTMLDivElement>) => {
    const data = press.current;
    if (!data || !event.isPrimary) return;
    const dx = event.clientX - data.x;
    if (!dragged.current && Math.abs(dx) < 5) return;
    const orbit = event.currentTarget;
    if (!dragged.current) {
      cancelAnimationFrame(frame.current);
      data.start = position;
      dragged.current = true;
      orbit.setPointerCapture(event.pointerId);
      orbit.dataset.dragging = '';
    }
    const elapsed = event.timeStamp - data.time;
    if (elapsed > 0) data.speed = .55 * data.speed + .45 * ((event.clientX - data.lastX) / elapsed);
    data.lastX = event.clientX;
    data.time = event.timeStamp;
    setPosition(data.start - dx / data.step);
  };

  const release = (event: PointerEvent<HTMLDivElement>) => {
    const data = press.current;
    if (!data || !event.isPrimary) return;
    press.current = null;
    if (!dragged.current) return;
    const orbit = event.currentTarget;
    delete orbit.dataset.dragging;
    if (event.type !== 'pointerup') return select(center);
    const dx = event.clientX - data.x;
    const velocity = event.timeStamp - data.time < 90 && !reduced ? data.speed : 0;
    const projected = data.start - (dx + Math.max(-2, Math.min(2, velocity)) * 165) / data.step;
    const next = Math.round(projected);
    const start = Math.round(data.start);
    select(next === start && Math.abs(dx) > data.step * .25 ? start - Math.sign(dx) : next);
  };

  const arrows = (
    <>
      <button type="button" className="diary-back" aria-label="上一张照片" onClick={() => advance(-1)}><Arrow back /></button>
      <button type="button" className="diary-forward" aria-label="下一张照片" onClick={() => advance(1)}><Arrow /></button>
    </>
  );
  return (
    <section ref={section} className="diary" id="daily" aria-labelledby="diary-title" onKeyDown={event => {
      if (event.target instanceof HTMLInputElement || (grid && !showFull)) return;
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault();
        advance(event.key === 'ArrowLeft' ? -1 : 1);
      }
    }}>
      <div className="wrap diary-head reveal" ref={heading}>
        <div>
          <p className="diary-index">02<span>/</span>PHOTO GALLERY</p>
          <h2 id="diary-title">写真展馆</h2>
        </div>
        <div className="diary-view" role="group" aria-label="浏览方式">
          <button type="button" onClick={() => setGrid(false)} aria-pressed={!grid} aria-label="环形相册">
            <svg width="21" height="21" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.5" fill="none" aria-hidden="true">
              <path d="M8 4h8v16H8zM5 7H2v10h3m14 0h3V7h-3"/>
            </svg>
            <span>环形</span>
          </button>
          <button type="button" onClick={() => setGrid(true)} aria-pressed={grid} aria-label="照片总览">
            <svg width="19" height="19" viewBox="0 0 20 20" stroke="currentColor" strokeWidth="1.3" fill="none" aria-hidden="true">
              <path d="M2 2h6v6H2zM12 2h6v6h-6zM2 12h6v6H2zM12 12h6v6h-6z" />
            </svg>
            <span>总览</span>
          </button>
        </div>
      </div>
      {grid ? (
        <div className="diary-grid wrap" ref={gridView}>
          {photos.map((photo, i) => (
            <button ref={i === active ? current : null} key={photo.src} type="button" onClick={() => open(i)}>
              <img
                loading="lazy" data-thumb={photo.thumbSrc} data-grid={photo.gridSrc} alt={photo.caption}
                style={{ objectPosition: photo.objectPosition }}
                onError={event => fallbackThumb(event.currentTarget, photo.src)}
              />
            </button>
          ))}
        </div>
      ) : (
        <>
          <div
            className="diary-orbit"
            role="group" aria-label="左右拖动或按方向键切换照片"
            onPointerDown={dragStart} onPointerMove={drag}
            onPointerUp={release} onPointerCancel={release}
            onLostPointerCapture={event => { if (event.target === event.currentTarget) release(event); }}
            onPointerLeave={() => { if (!dragged.current) press.current = null; }}
          >
            <div className="diary-drum">
              {slots.map(offset => {
                const slot = center + offset;
                const i = idx(slot);
                const photo = photos[i];
                const src = Math.abs(offset) <= 1 ? photo.src : photo.thumbSrc;
                return (
                  <button
                    className="diary-print" key={photo.src} type="button"
                    ref={i === active ? current : null}
                    disabled={Math.abs(slot - position) >= 3}
                    tabIndex={i === active ? 0 : -1}
                    aria-current={i === active} aria-label={(i === active ? '查看大图，' : '切换至') + photo.caption}
                    style={projection(slot - position)}
                    onClick={event => {
                      if (event.detail && dragged.current) return;
                      if (active === i) open(i);
                      else select(slot);
                    }}
                  >
                    {(near || showFull) && (
                      <>
                        <span className="diary-frame">
                          <img draggable={false} loading="lazy" src={src} alt={photo.caption}
                            style={{ objectPosition: photo.objectPosition }}
                            onError={event => fallbackThumb(event.currentTarget, photo.src)} />
                        </span>
                        <img className="diary-reflection" draggable={false} loading="lazy" src={src} alt=""
                          style={{ objectPosition: photo.objectPosition }}
                          onError={event => fallbackThumb(event.currentTarget, photo.src)} />
                      </>
                    )}
                    {i === active && (
                      <span className="diary-zoom">
                        <svg width="17" height="17" viewBox="0 0 20 20" stroke="currentColor" strokeWidth="1.5" fill="none" aria-hidden="true">
                          <path d="M3 8V3h5m4 0h5v5m0 4v5h-5m-4 0H3v-5" />
                        </svg>
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="diary-controls wrap">
            <PhotoCaption index={active} />
            <div className="diary-pager">
              {arrows}
              <input type="range" min="0" max={total - 1} value={active} aria-label="照片序号"
                aria-valuetext={'第 ' + (active + 1) + ' 张'} onChange={event => select(+event.target.value, false)} />
            </div>
          </div>
        </>
      )}
      <dialog
        className="diary-full" ref={dialog} aria-label="写真大图"
        onCancel={event => { event.preventDefault(); close(); }}
        onClose={event => {
          delete event.currentTarget.dataset.closing;
          setShowFull(false);
          current.current?.focus({ preventScroll: true });
        }}
        onClick={event => { if (event.target === event.currentTarget) close(); }}>
        <button type="button" className="diary-exit" aria-label="关闭大图" onClick={close}>
          <svg width="22" height="22" viewBox="0 0 22 22" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="M4 4l14 14M4 18 18 4" /></svg>
        </button>
        {showFull && <ViewerPhoto key={photos[active].src} index={active} stage={fullImage} advance={advance} />}
        {showFull && <PhotoCaption index={active} full />}
        {arrows}
      </dialog>
    </section>
  );
}
