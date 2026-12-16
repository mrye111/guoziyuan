import { content } from '../data/content';
import { Arrow, Brand } from './Nav';

export function Footer() {
  return <footer className="credits">
    <div className="wrap">
      <Brand/>
      <span>© 果子园 · GUOZI FAN SITE</span>
      {content.social.map(s => <a key={s.name} href={s.url} target="_blank" rel="noopener">{s.name} <Arrow angle={-45}/></a>)}
      <a href="#top">回到顶部 <Arrow angle={-90}/></a>
    </div>
  </footer>;
}
