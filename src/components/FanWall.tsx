import { content, type Photo } from '../data/content';
import { useNearScreen, useReveal } from '../hooks/useReveal';
import { Arrow } from './Nav';
import { Signature } from './Signature';

export function FanWall({ photos }: { photos: Photo[] }) {
  const reveal = useReveal();
  const [section, near] = useNearScreen<HTMLElement>();
  return <section ref={section} id="fanwall" className="atelier" aria-labelledby="fanwall-title">
    <div className="wrap reveal" ref={reveal}>
      <div>
        <span className="kicker"><b>05</b> / FAN ART</span>
        <h2 id="fanwall-title">粉丝二创</h2>
        <p>用画笔或剪辑，记录你眼中的果子。</p>
        {content.fanEmail
          ? <a href={'mailto:' + content.fanEmail + '?subject=果子园二创投稿'}>邮件投稿 <Arrow angle={-45}/></a>
          : <a href="#memes">分享你的表情包 <Arrow angle={90}/></a>}
      </div>
      <div className="atelier-print" aria-hidden="true">
        <div className="atelier-frame">
          <img decoding="async" src={near ? photos[0].src : undefined} alt="" />
        </div>
        <div className="atelier-frame">
          <img decoding="async" src={near ? photos[1].src : undefined} alt="" />
          <Signature />
        </div>
        <svg className="atelier-heart" viewBox="0 0 110 110" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round">
          <path d="M50 93C42 60 -12 23 12 15S53 39 54 48C64 -3 118 2 99 32L43 99"/>
        </svg>
      </div>
    </div>
  </section>;
}
