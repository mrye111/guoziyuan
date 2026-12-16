import { useRef, useState } from 'react';
import { content } from '../data/content';
import { useReveal, usePrefersReducedMotion } from '../hooks/useReveal';
import { NightSky } from './NightSky';
import './StarMessages.css';

interface StarMsg {
  name: string;
  text: string;
  ts?: number;
}

const STORE_KEY = 'guoziyuan.starMessages.v1';
const SOUND_KEY = 'guoziyuan.sound';

function loadMessages(): StarMsg[] {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr.filter(m => typeof m?.name === 'string' && typeof m?.text === 'string') : [];
  } catch {
    return [];
  }
}

let audioCtx: AudioContext | null = null;
function popSound(enabled: boolean) {
  if (!enabled) return;
  try {
    audioCtx = audioCtx || new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
    const t = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, t);
    osc.frequency.exponentialRampToValueAtTime(1180, t + 0.1);
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.exponentialRampToValueAtTime(0.12, t + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.26);
    osc.connect(gain).connect(audioCtx.destination);
    osc.start(t);
    osc.stop(t + 0.28);
  } catch {
    /* 浏览器不支持就安静 */
  }
}

export function StarMessages() {
  const wrapRef = useReveal<HTMLDivElement>();
  const skyRef = useRef<HTMLDivElement>(null);
  const reduced = usePrefersReducedMotion();
  const [userMsgs, setUserMsgs] = useState<StarMsg[]>(loadMessages);
  const [nick, setNick] = useState('');
  const [text, setText] = useState('');
  const [soundOn, setSoundOn] = useState(() => {
    try {
      return localStorage.getItem(SOUND_KEY) !== 'off';
    } catch {
      return true;
    }
  });

  const [selected, setSelected] = useState<number | null>(null);
  const [volatile, setVolatile] = useState(false);
  const sender = useRef<HTMLButtonElement>(null);
  const all: StarMsg[] = [...content.messages.seeds, ...userMsgs];
  const active = selected ?? Math.max(0, all.length - 1);
  const message = all[active];
  const group = Math.floor(active / slots.length);
  const base = group * slots.length;
  const page = all.slice(base, base + slots.length);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const msg = text.trim();
    if (!msg) return;
    const next = [...userMsgs, { name: nick.trim().slice(0, 12) || '匿名小星星', text: msg, ts: Date.now() }].slice(-60);
    setUserMsgs(next);
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(next));
      setVolatile(false);
    } catch {
      setVolatile(true);
    }
    setText('');
    popSound(soundOn && !reduced);

    setSelected(content.messages.seeds.length + next.length - 1);
    if (reduced) return;
    requestAnimationFrame(() => {
      const star = skyRef.current?.querySelector<HTMLElement>('[aria-pressed=true]');
      if (!star || !sender.current) return;
      const from = sender.current.getBoundingClientRect();
      const to = star.getBoundingClientRect();
      const scale = to.width / star.offsetWidth;
      const x = (from.left + from.width / 2 - to.left - to.width / 2) / scale;
      const y = (from.top + from.height / 2 - to.top - to.height / 2) / scale;
      // 光尾沿同一条路径依次追上主星。
      star.querySelectorAll('i, svg').forEach((el, i) => {
        el.animate([
          { transform: 'translate(' + x + 'px,' + y + 'px) scale(.2)', opacity: .5 },
          { transform: 'translate(' + (x * .6 - 32) + 'px,' + (y * .36) + 'px) scale(1)', opacity: 1, offset: .42 },
          { transform: 'translate(0, 0) scale(1.6)', opacity: 1, offset: .8 },
          { transform: 'scale(1)', opacity: i ? 0 : 1 },
        ], { duration: 860, delay: 32 * i, easing: 'cubic-bezier(.35,.05,.2,1)', fill: 'backwards' });
      });
    });
  };

  const toggleSound = () => {
    const next = !soundOn;
    setSoundOn(next);
    try {
      localStorage.setItem(SOUND_KEY, next ? 'on' : 'off');
    } catch {
      /* ignore */
    }
    if (next) popSound(true);
  };

  return (
    <section id="stars" className="night" aria-labelledby="night-title">
      <NightSky reduced={reduced} />
      <div className="wrap night-content">
        <div className="night-head reveal" ref={wrapRef}>
          <p className="night-index">07<span>/</span>STARRY NIGHT</p>
          <h2 id="night-title">星光留言</h2>
          <p>点一颗星星，读一封写给果子的信。</p>
          <button type="button" className="night-sound" onClick={toggleSound} aria-pressed={soundOn} aria-label="留言音效" title={soundOn ? '关闭音效' : '打开音效'}>
            <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M11 5 6 9H2v6h4l5 4V5z" />
              <path d={soundOn ? 'M15 8a6 6 0 010 8m4-11a10 10 0 010 14' : 'M22 9l-6 6m0-6 6 6'} />
            </svg>
          </button>
        </div>
        <div className="night-sky" ref={skyRef}>
          <svg className="night-path" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            <polyline points={page.map((_, i) => slots[i].join(',')).join(' ')} vectorEffect="non-scaling-stroke" />
          </svg>
          {page.map((m, i) => (
            <button key={base + i} type="button" aria-label={'查看' + m.name + '的留言'} aria-pressed={active === base + i}
              className="night-point"
              style={{ left: slots[i][0] + '%', top: slots[i][1] + '%' }}
              onClick={() => { setSelected(base + i); popSound(soundOn && !reduced); }}>
              <svg width={17 + (i * 7) % 13} viewBox="0 0 36 36" fill="currentColor" aria-hidden="true" style={{ animationDelay: -i * .7 + 's' }}>
                <path d="M18 0C19 15 21 17 36 18C21 19 19 21 18 36C17 21 15 19 0 18C15 17 17 15 18 0" />
              </svg>
              {active === base + i && <><i/><i/><i/><i/></>}
            </button>
          ))}
        </div>
        <div className="night-mail">
          <button type="button" disabled={all.length < 2} aria-label="上一封留言"
            onClick={() => setSelected((active + all.length - 1) % all.length)}>
            <svg width="23" height="23" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.35" fill="none" aria-hidden="true"><path d="M21 12H3m7-7-7 7 7 7" /></svg>
          </button>
          <div aria-live="polite">
            {message ? (
              <blockquote key={String(message.ts) + active}>
                <p>{message.text}</p>
                <cite>{message.name} <span>{message.ts ? new Date(message.ts).toLocaleDateString('zh-CN') : '示例留言'}</span></cite>
              </blockquote>
            ) : <p>写下第一封信，点亮这片夜空。</p>}
          </div>
          <button type="button" disabled={all.length < 2} aria-label="下一封留言"
            onClick={() => setSelected((active + 1) % all.length)}>
            <svg width="23" height="23" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.35" fill="none" aria-hidden="true"><path d="M3 12h18m-7-7 7 7-7 7" /></svg>
          </button>
        </div>
        <form onSubmit={submit} className="night-post">
          <input id="starNick" aria-label="你的昵称" placeholder="昵称（可匿名）" autoComplete="nickname" value={nick} maxLength={12} onChange={event => setNick(event.target.value)} />
          <div>
            <textarea id="starMsg" aria-label="想对果子说的话" placeholder="想对果子说的话…" required maxLength={content.messages.maxLength}
              rows={1} value={text} onChange={event => setText(event.target.value)} />
            <span>{text.length} / {content.messages.maxLength}</span>
          </div>
          <button type="submit" ref={sender} disabled={!text.trim()}>
            <svg width="17" viewBox="0 0 36 36" fill="currentColor" aria-hidden="true">
              <path d="M18 0C19 15 21 17 36 18C21 19 19 21 18 36C17 21 15 19 0 18C15 17 17 15 18 0" />
            </svg>
            点亮一颗星
          </button>
        </form>
        <p className="night-note" role="status">{volatile ? '浏览器无法保存，这条留言将在刷新后消失。' : '你的留言仅保存在当前浏览器，只有你能看到。'}</p>
      </div>
    </section>
  );
}

const slots = [
  [7, 64], [19, 35], [34, 60], [45, 28], [60, 48], [72, 14],
  [85, 38], [94, 73], [74, 70], [58, 91], [41, 86], [23, 91],
];
