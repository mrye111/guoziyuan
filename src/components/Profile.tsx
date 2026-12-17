import type { RefObject } from 'react';
import { content, type LiveStatus, type Photo } from '../data/content';
import { Arrow } from './Nav';

const dayCount = new Set(content.streams.map(item => item.date)).size;

interface ProfileProps {
  destination: RefObject<HTMLDivElement | null>;
  status: LiveStatus | null;
  cover: Photo;
  film: Photo[];
}

export function Profile({ destination, status, cover, film }: ProfileProps) {
  return (
    <section className="profile" aria-label="关于果子">
      <div className="wrap">
        <div className="profile-album">
          <div ref={destination} className="profile-slot" aria-hidden="true">
            <img src={cover.src} alt="" />
          </div>
          <div className="profile-film" aria-label="视频定格">
            {film.map((photo, index) =>
              <img key={index} loading="lazy" src={photo.thumbSrc} alt={photo.caption} width="270" height="270" />
            )}
          </div>
        </div>
        <div className="profile-bio">
          <p className="kicker">HUYA &nbsp; / &nbsp; 158924</p>
          <h2>果子<span>Guozi</span></h2>
          <p>从水友赛到户外挑战，已收录 {dayCount} 天直播。</p>
          <div>
            {content.social.map(s => (
              <a key={s.name} href={s.url} target="_blank" rel="noopener">
                {s.name === '虎牙' && status?.isLive ? '虎牙直播中' : s.name}<Arrow angle={-45} />
              </a>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
