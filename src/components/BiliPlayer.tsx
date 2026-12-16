import { createContext, useContext, useRef, useState, type ReactNode } from 'react';
import './bili-player.css';

interface Video { title: string; url: string }
const PlayerContext = createContext<((video: Video) => void) | null>(null);

export function biliId(url: string) {
  return url.match(/^https:\/\/www\.bilibili\.com\/video\/(BV[0-9A-Za-z]{10})(?:[/?#]|$)/)?.[1];
}

export function PlayButton({ video, children, label, className }: {
  video: Video;
  children: ReactNode;
  label: string;
  className: string;
}) {
  const play = useContext(PlayerContext);
  return (
    <button type="button" className={className} title={video.title} aria-label={label}
      aria-haspopup="dialog" onClick={() => play?.(video)}>
      {children}
    </button>
  );
}

export function PlayIcon() {
  return <svg width="19" height="19" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M6 4a1.25 1.25 0 0 1 1.9-1.06l13 8a1.24 1.24 0 0 1 0 2.12l-13 8A1.25 1.25 0 0 1 6 20Z"/>
  </svg>;
}

export function BiliPlayer({ children, onOpenChange }: {
  children: ReactNode;
  onOpenChange: (open: boolean) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [current, setCurrent] = useState<Video | null>(null);
  const [attempt, setAttempt] = useState(0);

  function play(video: Video) {
    setCurrent(video);
    dialog.current?.showModal();
    onOpenChange(true);
  }

  const bvid = current && biliId(current.url);

  return (
    <PlayerContext.Provider value={play}>
      {children}
      <dialog className="bili-player" ref={dialog} aria-labelledby="playing-title"
        onClick={event => { if (event.target === event.currentTarget) dialog.current?.close(); }}
        onClose={() => {
          setCurrent(null);
          onOpenChange(false);
        }}>
        <div className="bili-frame">
          <header>
            <h2 id="playing-title">{current?.title}</h2>
            <button type="button" aria-label="关闭播放器" onClick={() => dialog.current?.close()}>
              <svg width="22" height="22" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                <path d="m5 5 14 14M5 19 19 5"/>
              </svg>
            </button>
          </header>
          {bvid ? (
            <iframe key={attempt} title={current?.title}
              src={'https://player.bilibili.com/player.html?bvid=' + bvid + '&p=1&autoplay=1&danmaku=0'}
              sandbox="allow-scripts allow-same-origin allow-presentation"
              allow="autoplay; fullscreen; picture-in-picture" allowFullScreen />
          ) : current && <p role="alert">这条视频的链接暂时无法播放。</p>}
          <div className="bili-bar">
            {bvid && <a href={`https://www.bilibili.com/video/${bvid}`} target="_blank" rel="noopener noreferrer">在 B 站查看原视频 ↗</a>}
            {bvid && <button type="button" onClick={() => setAttempt(n => n + 1)}>重新加载</button>}
          </div>
        </div>
      </dialog>
    </PlayerContext.Provider>
  );
}
