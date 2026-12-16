import { useEffect, useRef, useState } from 'react';
import { content } from '../data/content';

const chapters = [
  ['top', '首页'], ['clips', '放映厅'], ['daily', '写真展馆'], ['timeline', '时光轴'], ['calendar', '直播日历'],
  ['fanwall', '粉丝二创'], ['memes', '表情包'], ['stars', '星光留言'],
];

export function Brand() {
  return (
    <a className="brand" href="#top" aria-label="果子园首页">
      <svg width="29" height="34" viewBox="0 0 32 36" aria-hidden="true">
        <path fill="currentColor" d="M19 0Q17 17 32 18Q18 20 12 36Q15 20 0 18Q14 16 19 0"/>
        <path fill="currentColor" d="M27 0Q27 6 32 6Q27 7 25 12Q26 7 21 6Q26 5 27 0"/>
      </svg>
      果子园
    </a>
  );
}

export function Arrow({ angle = 0 }: { angle?: number }) {
  return <svg width="21" height="21" viewBox="0 0 24 24" fill="none" style={{ transform: 'rotate(' + angle + 'deg)' }} aria-hidden="true">
    <path d="M3 12h17m-7-7 7 7-7 7" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/>
  </svg>;
}

export function Nav() {
  const [active, setActive] = useState('top');
  const [open, setOpen] = useState(false);
  const [condensed, setCondensed] = useState(() => window.scrollY > 20);
  const panel = useRef<HTMLElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const elements = chapters.map(([id]) => document.getElementById(id)!);
    const update = () => {
      const page = document.documentElement;
      const progress = scrollY / Math.max(1, page.scrollHeight - innerHeight);
      setCondensed(scrollY > 20);
      panel.current?.style.setProperty('--progress', String(progress));
      const section = elements.filter(el => el?.getBoundingClientRect().top <= innerHeight * .33).pop();
      setActive(progress > .99 ? 'stars' : section?.id ?? 'top');
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { setOpen(false); toggle.current?.focus(); }
    };
    const target = elements.find(el => el?.id === location.hash.slice(1));
    if (target && !scrollY) target.scrollIntoView({ behavior: 'instant' });
    update();
    const layout = new ResizeObserver(update);
    layout.observe(document.body);
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    const head = panel.current!;
    head.addEventListener('keydown', escape);
    return () => {
      window.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
      layout.disconnect();
      head.removeEventListener('keydown', escape);
    };
  }, []);
  return <header className={'mast' + (condensed ? ' condensed' : '') + (open ? ' expanded' : '')} ref={panel}
    onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false); }}
    onClick={e => { if ((e.target as Element).closest('a')) setOpen(false); }}>
    <div className="wrap mast-inner">
      <Brand/>
      <a href={content.live.liveUrl} target="_blank" rel="noopener" className="to-live">
        去直播间 <Arrow angle={-45}/>
      </a>
      <button className="chapter-toggle" ref={toggle} onClick={() => setOpen(!open)} aria-controls="chapters" aria-label={open ? '收起导航' : '展开导航'} aria-expanded={open}><i/><i/></button>
      <nav id="chapters" aria-label="站内导航">
        {chapters.map(([id, label]) => <a key={id} href={'#'+id} aria-current={active === id ? 'location' : undefined}>{label}</a>)}
      </nav>
    </div>
  </header>;
}
