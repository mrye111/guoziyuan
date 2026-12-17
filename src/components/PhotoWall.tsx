import { useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import type { DiaryPhoto } from '../data/content';
import { useNearScreen, usePrefersReducedMotion, useReveal } from '../hooks/useReveal';
import './PhotoDiary.css';

const pad = (n: number) => String(n).padStart(2, '0');
const wrap = (index: number, total: number) => ((index % total) + total) % total;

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
function openingFrames(thumb: HTMLElement, image: HTMLElement, focusX = 50) {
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

function PhotoCaption({ photos, index, full = false }: { photos: DiaryPhoto[]; index: number; full?: boolean }) {
  const photo = photos[index];
  const source = full ? photo.source : undefined;
  return (
    <div className="diary-caption" aria-live="polite" aria-atomic="true">
      <span className="diary-count">{pad(index + 1)} <i>/</i> {pad(photos.length)}</span>
      <p>{photo.caption}</p>
      {source && (
        <a className="diary-source" href={source.url} target="_blank" rel="noopener noreferrer" title={source.title}>
          {source.date && <time dateTime={source.date}>{source.date}</time>}
          <span>
            {source.kind === '其他' ? '来源' : source.kind === '投稿' ? '虎牙投稿' : '虎牙回放'}
            {source.second != null && ` ${frameTime(source.second)}`} <span aria-hidden="true">↗</span>
          </span>
        </a>
      )}
    </div>
  );
}

function GalleryTitle() {
  return (
    <div>
      <p className="diary-index">02<span>/</span>PHOTO GALLERY</p>
      <h2 id="diary-title">写真展馆</h2>
    </div>
  );
}

export function PhotoWall({ photos }: { photos: DiaryPhoto[] }) {
  const [section, near] = useNearScreen<HTMLElement>();
  return (
    <section ref={section} className="diary" id="daily" aria-labelledby="diary-title">
      {photos?.length ? <PhotoGallery photos={photos} near={near} /> : (
        <>
          <div className="wrap diary-head"><GalleryTitle /></div>
          <p className="wrap diary-empty" role="status">
            照片暂时无法加载。<button type="button" className="underline" onClick={() => location.reload()}>重新加载</button>
          </p>
        </>
      )}
    </section>
  );
}

function PhotoGallery({ photos, near }: { photos: DiaryPhoto[]; near: boolean }) {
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
  const [scrub, setScrub] = useState<{ index: number; sample: number; time: number } | null>(null);
  const total = photos.length;
  const count = Math.min(7, total);
  const slots = Array.from({ length: count }, (_, i) => i - Math.floor((count - 1) / 2));
  const center = Math.round(position);
  const active = wrap(center, total);
  const photo = photos[active];
  const displayed = scrub && scrub.sample < total ? scrub.sample : active;
  const [settled, setSettled] = useState(photo.id);
  const [error, setError] = useState('');
  const previous = useRef(photos);
  const loaded = useRef(new Set<string>());
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const press = useRef<{ start: number; x: number; lastX: number; time: number; speed: number; step: number } | null>(null);
  const dragged = useRef(false);

  useLayoutEffect(() => () => cancelAnimationFrame(frame.current), []);

  useLayoutEffect(() => {
    const old = previous.current;
    previous.current = photos;
    if (old.length === total && old.every((item, index) => item.id === photos[index].id)) return;
    const oldIndex = wrap(center, old.length);
    const match = photos.findIndex(item => item.id === old[oldIndex].id);
    const next = match < 0 ? Math.min(oldIndex, total - 1) : match;
    cancelAnimationFrame(frame.current);
    target.current = next;
    press.current = null;
    setPosition(next);
    setSettled(photos[next].id);
    setScrub(null);
    if (total === 1) setGrid(false);
  }, [photos]);

  // 连续翻页时先复用已加载的预览，停留后才请求当前照片的清晰图。
  useLayoutEffect(() => {
    if (settled === photo.id) return;
    const timer = window.setTimeout(() => setSettled(photo.id), 120);
    return () => clearTimeout(timer);
  }, [settled, photo.id]);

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
  }, [grid, photos]);

  const select = (next: number, animate = true) => {
    cancelAnimationFrame(frame.current);
    setScrub(null);
    target.current = next;
    if (reduced || total < 3 || !animate || showFull || position === next) {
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

  // 进度条即时跟手。拖动时只抽取少量中央小图，松手或停稳后再更新整排。
  const seek = (next: number) => {
    cancelAnimationFrame(frame.current);
    const time = performance.now();
    setScrub(previous => previous && time - previous.time < 100
      ? { ...previous, index: next }
      : { index: next, sample: next, time });
  };
  const finishSeek = () => {
    if (!scrub || scrub.index >= total) return;
    select(scrub.index, false);
    setSettled(photos[scrub.index].id);
  };
  useLayoutEffect(() => {
    if (scrub === null) return;
    const timer = window.setTimeout(finishSeek, 140);
    return () => clearTimeout(timer);
  }, [scrub, photos]);

  const advance = (delta: number) => {
    if (total > 1 && !dialog.current?.hasAttribute('data-closing')) select(target.current + delta);
  };
  const open = (index: number) => {
    select(index, false);
    setSettled(photos[index].id);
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
    setError('');
    const showPreview = () => {
      image.style.setProperty('--preview', `url("${preview.currentSrc || preview.src}")`);
      const visible = detail.naturalWidth ? detail : preview;
      if (visible.naturalWidth) {
        image.style.setProperty('--ratio', String(visible.naturalWidth / visible.naturalHeight));
      }
    };
    showPreview();
    if (!preview.naturalWidth) preview.addEventListener('load', showPreview, { once: true });
    if (modal.open) {
      // 从带出处的照片翻到旧照片，原链接卸载后将焦点留在查看器。
      if (!modal.contains(document.activeElement)) modal.querySelector('button')?.focus({ preventScroll: true });
    } else {
      modal.showModal();
      if (!reduced) image.animate(openingFrames(thumb, image, photo.source?.focusX), {
        duration: 430, easing: 'cubic-bezier(.2,.75,.2,1)',
      });
    }
    return () => {
      preview.removeEventListener('load', showPreview);
      swipe.current = null;
    };
  }, [photo.id, photo.src, photo.thumbSrc, photo.gridSrc, showFull, reduced]);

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
    const transition = image.animate(openingFrames(thumb, image, photo.source?.focusX), {
      direction: 'reverse', duration: 340, easing: 'ease-in-out', fill: 'forwards',
    });
    transition.onfinish = transition.oncancel = () => modal.close();
  };

  const dragStart = (event: PointerEvent<HTMLDivElement>) => {
    if (total < 2 || !event.isPrimary || event.button !== 0) return;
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

  const arrows = total > 1 && (
    <>
      <button type="button" className="diary-back" aria-label="上一张照片" onClick={() => advance(-1)}><Arrow back /></button>
      <button type="button" className="diary-forward" aria-label="下一张照片" onClick={() => advance(1)}><Arrow /></button>
    </>
  );
  return (
    <div onKeyDown={event => {
      if (event.target instanceof HTMLInputElement || (grid && !showFull)) return;
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault();
        advance(event.key === 'ArrowLeft' ? -1 : 1);
      }
    }}>
      <div className="wrap diary-head reveal" ref={heading}>
        <GalleryTitle />
        {total > 1 && <div className="diary-view" role="group" aria-label="浏览方式">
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
        </div>}
      </div>
      {grid ? (
        <div className="diary-grid wrap" ref={gridView}>
          {photos.map((photo, i) => (
            <button ref={i === active ? current : null} key={photo.id} type="button" onClick={() => open(i)}>
              <img
                key={`${photo.gridSrc} ${photo.thumbSrc}`}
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
            role="group" aria-label={total > 1 ? '左右拖动或按方向键切换照片' : '照片'}
            onPointerDown={dragStart} onPointerMove={drag}
            onPointerUp={release} onPointerCancel={release}
            onLostPointerCapture={event => { if (event.target === event.currentTarget) release(event); }}
            onPointerLeave={() => { if (!dragged.current) press.current = null; }}
          >
            <div className="diary-drum">
              {slots.map(offset => {
                const slot = center + offset;
                const i = wrap(slot, total);
                const item = photos[i === active ? displayed : i];
                const clear = loaded.current.has(item.src) ||
                  (!showFull && !scrub && photo.id === settled && Math.abs(offset) <= 1);
                const src = clear ? item.src : item.thumbSrc;
                const fallback = clear ? item.thumbSrc : item.src;
                const visible = showFull ? i === active || loaded.current.has(src) : near;
                return (
                  <button
                    className="diary-print" key={photos[i].id} type="button"
                    ref={i === active ? current : null}
                    disabled={Math.abs(slot - position) >= 3}
                    tabIndex={i === active ? 0 : -1}
                    aria-current={i === active} aria-label={(i === active ? '查看大图，' : '切换至') + item.caption}
                    style={projection(slot - position)}
                    onClick={event => {
                      if (event.detail && dragged.current) return;
                      if (active === i) open(displayed);
                      else select(slot);
                    }}
                  >
                    {visible && (
                      <>
                        <span className="diary-frame">
                          <img draggable={false} loading="lazy" src={src} alt={item.caption}
                            style={{ objectPosition: item.objectPosition }}
                            onLoad={event => loaded.current.add(event.currentTarget.getAttribute('src')!)}
                            onError={event => fallbackThumb(event.currentTarget, fallback)} />
                        </span>
                        <img className="diary-reflection" draggable={false} loading="lazy" src={src} alt=""
                          style={{ objectPosition: item.objectPosition }}
                          onError={event => fallbackThumb(event.currentTarget, fallback)} />
                      </>
                    )}
                    {i === active && (
                      <span className="diary-expand">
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
            <PhotoCaption photos={photos} index={displayed} />
            {total > 1 && <div className="diary-pager">
              {arrows}
              <input type="range" min="0" max={total - 1} value={scrub?.index ?? active} aria-label="照片序号"
                aria-valuetext={'第 ' + ((scrub?.index ?? active) + 1) + ' 张'}
                onChange={event => seek(event.target.valueAsNumber)}
                onPointerUp={finishSeek} onKeyUp={finishSeek} onBlur={finishSeek} />
            </div>}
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
        {showFull && (
          <>
            <div className="diary-stage" key={photo.id} ref={fullImage}
              onPointerDown={event => {
                if (!event.isPrimary || event.button !== 0) {
                  swipe.current = null;
                  return;
                }
                swipe.current = { x: event.clientX, y: event.clientY };
                event.currentTarget.setPointerCapture(event.pointerId);
              }}
              onPointerCancel={() => { swipe.current = null; }}
              onPointerUp={event => {
                const start = swipe.current;
                swipe.current = null;
                if (!start || !event.isPrimary) return;
                const dx = start.x - event.clientX;
                if (Math.abs(dx) > Math.max(40, Math.abs(start.y - event.clientY))) advance(Math.sign(dx));
              }}>
              <img draggable={false} fetchPriority="high" decoding="async" alt={photo.caption}
                src={settled === photo.id || loaded.current.has(photo.src) ? photo.src : undefined}
                onLoad={event => {
                  const image = event.currentTarget;
                  loaded.current.add(image.getAttribute('src')!);
                  fullImage.current!.style.setProperty('--ratio', String(image.naturalWidth / image.naturalHeight));
                }}
                onError={event => {
                  const image = event.currentTarget;
                  if (image.getAttribute('src') === photo.src) image.src = photo.thumbSrc;
                  else setError('照片暂时无法加载');
                }} />
              {error && <p role="status">{error}</p>}
            </div>
            <PhotoCaption photos={photos} index={active} full />
          </>
        )}
        {arrows}
      </dialog>
    </div>
  );
}
