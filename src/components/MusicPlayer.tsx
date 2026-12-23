import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { content } from '../data/content';
import './music-player.css';

const track = content.music;
const enabledKey = 'guoziyuan.music.enabled';
const volumeKey = 'guoziyuan.music.volume';

function preference(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function remember(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // 隐私模式下仍保留本次访问的播放选择。
  }
}

function clock(seconds: number) {
  return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
}

function level(value: number): CSSProperties {
  return { '--level': `${value * 100}%` } as CSSProperties;
}

// 在固定锚点上测量，只移动内部控件，避免播放器与翻页按钮互相挤动。
function avoidControls(dock: HTMLElement) {
  const area = dock.getBoundingClientRect();
  let bottom = area.bottom;
  const controls = document.querySelectorAll(
    '.diary-controls, .month-next, .archive-tools, .archive-week, .archive-dates button, .night-sound, .night-mail button:last-child, .night-post button'
  );
  for (let i = controls.length - 1; i >= 0; i--) {
    const rect = controls[i].getBoundingClientRect();
    if (rect.right < area.left - 8 || rect.bottom < bottom - area.height - 8 || rect.top > bottom + 8) continue;
    if (rect.top > area.height + 82) bottom = rect.top - 8;
  }
  dock.style.setProperty('--music-lift', `${Math.round(bottom - area.bottom)}px`);
}

export function MusicPlayer({ videoOpen }: { videoOpen: boolean }) {
  const audio = useRef<HTMLAudioElement>(null);
  const dock = useRef<HTMLElement>(null);
  const details = useRef<HTMLButtonElement>(null);
  const [enabled, setEnabled] = useState(() => preference(enabledKey) !== 'off');
  const [volume, setVolume] = useState(() => {
    const value = Number(preference(volumeKey) ?? .3);
    return value >= 0 && value <= 1 ? value : .3;
  });
  const [playing, setPlaying] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState(0);
  const [duration, setDuration] = useState(0);

  useEffect(() => {
    const song = audio.current!;
    song.volume = volume;
  }, [volume]);

  useEffect(() => {
    if (open) return;
    const element = dock.current!;
    avoidControls(element);
    let timer = 0;
    const update = () => {
      clearTimeout(timer);
      timer = window.setTimeout(() => avoidControls(element), 100);
    };
    const resize = new ResizeObserver(update);
    resize.observe(document.body);
    resize.observe(element);
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    return () => {
      clearTimeout(timer);
      resize.disconnect();
      window.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, [open]);

  function play(song: HTMLAudioElement) {
    if (!song.paused || document.hidden) return;
    setFailed(false);
    song.play().catch((error: DOMException) => {
      if (error.name === 'AbortError' || !song.paused) return;
      if (error.name === 'NotAllowedError') setBlocked(true);
      else setFailed(true);
    });
  }

  // 视频和切到后台只暂时让出声音，保留暂停前的进度及用户选择。
  useEffect(() => {
    const song = audio.current!;
    if (!enabled || videoOpen) { song.pause(); return; }
    const pause = () => song.pause();
    const sync = () => {
      if (document.hidden) pause();
      else if (!song.error) play(song);
    };
    sync();
    document.addEventListener('visibilitychange', sync);
    window.addEventListener('pagehide', pause);
    window.addEventListener('pageshow', sync);
    return () => {
      document.removeEventListener('visibilitychange', sync);
      window.removeEventListener('pagehide', pause);
      window.removeEventListener('pageshow', sync);
    };
  }, [enabled, videoOpen]);

  useEffect(() => {
    if (!enabled || videoOpen || !blocked || failed) return;
    const retry = (event: Event) => {
      if (event instanceof KeyboardEvent && (event.repeat || event.metaKey || event.ctrlKey || event.altKey)) return;
      if (event.target instanceof Element &&
        event.target.closest('.music-toggle, [aria-haspopup="dialog"], a[target="_blank"], input, textarea')) return;
      play(audio.current!);
    };
    window.addEventListener('click', retry);
    window.addEventListener('keydown', retry);
    return () => {
      window.removeEventListener('click', retry);
      window.removeEventListener('keydown', retry);
    };
  }, [blocked, enabled, videoOpen, failed]);

  useEffect(() => {
    if (!open) return;
    const dismiss = (event: Event) => {
      if (!dock.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        details.current?.focus({ preventScroll: true });
      }
    };
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('focusin', dismiss);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('focusin', dismiss);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);

  function toggle() {
    const song = audio.current!;
    const next = song.paused;
    setEnabled(next);
    remember(enabledKey, next ? 'on' : 'off');
    if (next) {
      if (song.error) song.load();
      play(song);
    } else {
      song.pause();
    }
  }

  const action = failed ? '重试播放' : playing ? '暂停' : '播放';
  const label = `${action}《${track.title}》 · ${track.artist}`;
  return (
    <aside className="music-dock" ref={dock} aria-label="背景音乐" data-playing={playing}>
      <audio ref={audio} src={track.src} loop preload={open ? 'metadata' : 'none'}
        onPlaying={() => { setPlaying(true); setBlocked(false); }}
        onPause={() => setPlaying(false)}
        onError={() => { setFailed(true); setPlaying(false); }}
        onDurationChange={event => {
          const length = event.currentTarget.duration;
          setDuration(Number.isFinite(length) ? length : 0);
        }}
        onTimeUpdate={event => { if (open) setPosition(event.currentTarget.currentTime); }}
      />
      <div className="music-bar">
        <button type="button" className="music-toggle" onClick={toggle} aria-label={label} title={label}>
          <span className="music-disc" aria-hidden="true" />
          <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
            <path d={playing ? 'M3 2h3.6v12H3zm6.4 0H13v12H9.4z' : 'M4 2a.7.7 0 011-.6l9 6a.7.7 0 010 1.2l-9 6a.7.7 0 01-1-.6z'} />
          </svg>
        </button>
        <button type="button" className="music-details" ref={details}
          aria-label={open ? '收起音乐控制' : '展开音乐控制'} aria-expanded={open} aria-controls="music-panel"
          onClick={() => {
            setPosition(audio.current!.currentTime);
            setOpen(!open);
          }}>
          <span className="music-info"><strong>{track.title}</strong><span>{failed ? '加载失败' : track.artist}</span></span>
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
            <path d="M3 10l5-5 5 5" />
          </svg>
        </button>
      </div>
      <div className="music-panel" id="music-panel" hidden={!open}>
        <div className="music-heading">
          <strong>{track.title}</strong>
          <span>{track.artist}</span>
          <span className="music-wave" aria-hidden="true"><i/><i/><i/><i/><i/></span>
        </div>
        {failed ? <p role="alert">音乐加载失败，点击唱片重试</p> : (
          <>
            <input type="range" aria-label="播放进度" min="0" max={duration} step="0.1" value={position}
              style={level(duration ? position / duration : 0)}
              aria-valuetext={`${clock(position)} / ${clock(duration)}`} disabled={!duration}
              onChange={event => {
                const time = event.currentTarget.valueAsNumber;
                audio.current!.currentTime = time;
                setPosition(time);
              }} />
            <div className="music-times"><span>{clock(position)}</span><span>{clock(duration)}</span></div>
          </>
        )}
        <label className="music-volume">
          <svg width="17" height="17" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
            <path d="M3 7h3l5-4v14l-5-4H3zM14 7q3 3 0 6m2-8q5 5 0 10" strokeLinejoin="round"/>
          </svg>
          <input type="range" aria-label="音乐音量" min="0" max="1" step=".01" value={volume}
            style={level(volume)}
            aria-valuetext={`${Math.round(volume * 100)}%`}
            onChange={event => {
              setVolume(event.currentTarget.valueAsNumber);
              remember(volumeKey, event.currentTarget.value);
            }} />
          <span>{Math.round(volume * 100)}%</span>
        </label>
      </div>
    </aside>
  );
}
