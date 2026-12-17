import { replayLabel } from '../data/replays';
import { useState } from 'react';
import { content, type StreamDay } from '../data/content';
import { PlayButton, PlayIcon } from './BiliPlayer';
import { Timeline } from './Timeline';
import type { PublicGallery } from '../data/gallery';
import './archive.css';

const weekdays = ['一', '二', '三', '四', '五', '六', '日'];
const pad = (value: number) => String(value).padStart(2, '0');
const monthKey = (date: Date) => date.getFullYear() + '-' + pad(date.getMonth() + 1);

// One stream may have several uploads, including recordings on both platforms.
const byDay = new Map<string, StreamDay[]>();
for (const stream of content.streams) {
  const entries = byDay.get(stream.date);
  if (entries) entries.push(stream);
  else byDay.set(stream.date, [stream]);
}
const days = [...byDay.keys()].sort();
const latest = days.at(-1);

function ReplayLinks({ selected }: { selected?: string }) {
  const sessions = selected && byDay.get(selected);
  if (!selected || !sessions) return <p className="archive-empty">这个月还没有回放</p>;
  const [, month, day] = selected.split('-');
  return (
    <>
      <h3><time dateTime={selected}>{Number(month)} 月 {Number(day)} 日</time> · {sessions.length} 条回放</h3>
      {sessions.map((item, i) => {
        const huya = item.url.includes('huya.com/');
        const details = <>
          <span>{pad(i + 1)}</span>
          <span className="archive-replay-name">{replayLabel(item)}</span>
          <span>{huya ? '虎牙' : 'B 站'}</span>
        </>;
        return huya ? (
          <a className="archive-replay" key={item.url} href={item.url} title={item.title} target="_blank" rel="noopener noreferrer">
            {details}
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" width="19" height="19" aria-hidden="true">
              <path d="M5 19 19 5M6 5h13v13" />
            </svg>
          </a>
        ) : (
          <PlayButton key={item.url} className="archive-replay" video={item} label={'播放 B 站回放《' + item.title + '》'}>
            {details}<PlayIcon/>
          </PlayButton>
        );
      })}
    </>
  );
}

export function LiveHistory({ covers }: Pick<PublicGallery, 'covers'>) {
  const now = new Date();
  const current = monthKey(now);
  const today = current + '-' + pad(now.getDate());
  const [month, setMonth] = useState(latest?.slice(0, 7) || current);
  const [selected, setSelected] = useState(latest);
  const [year, number] = month.split('-').map(Number);
  const offset = (new Date(year, number - 1, 1).getDay() + 6) % 7;
  const length = new Date(year, number, 0).getDate();
  const activeDays = days.filter((date) => date.startsWith(month));
  const total = activeDays.reduce((count, date) => count + byDay.get(date)!.length, 0);
  const showMonth = (key: string) => {
    setMonth(key);
    setSelected(days.filter((date) => date.startsWith(key)).at(-1));
  };

  const calendar = (
    <section id="calendar" className="archive" aria-labelledby="archive-heading">
      <div className="wrap archive-layout">
        <header>
          <p className="archive-tag"><span>04</span> / &nbsp;LIVE ARCHIVE</p>
          <h2 id="archive-heading">直播日历</h2>
          <p className="archive-count">该月收录 <b>{activeDays.length}</b> 天，共 <b>{total}</b> 条回放</p>
        </header>
        <div className="archive-calendar">
          <div className="archive-tools">
            <h3 aria-live="polite" aria-label={year + ' 年 ' + number + ' 月'}>
              <time dateTime={month}>{year} <i>/</i> {pad(number)}</time>
            </h3>
            {month !== current ? (
              <button type="button" onClick={() => showMonth(current)}>回到本月</button>
            ) : latest && latest.slice(0, 7) !== current ? (
              <button type="button" onClick={() => showMonth(latest.slice(0, 7))}>最新回放</button>
            ) : null}
            {[-1, 1].map((step) => (
              <button
                key={step}
                type="button"
                className="archive-arrow"
                aria-label={step < 0 ? '上个月' : '下个月'}
                onClick={() => showMonth(monthKey(new Date(year, number - 1 + step, 1)))}
                disabled={step < 0 ? !days.length || month <= days[0].slice(0, 7) : month >= current}
              >
                <svg width="18" height="18" viewBox="0 0 24 24" stroke="currentColor" fill="none" strokeWidth="1.6" aria-hidden="true">
                  <path d={step < 0 ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7'} />
                </svg>
              </button>
            ))}
          </div>
          <div className="archive-week">{weekdays.map((day) => <span key={day}>{day}</span>)}</div>
          <div key={month} className="archive-dates">
            {Array.from({ length }, (_, i) => {
              const date = month + '-' + pad(i + 1);
              const count = byDay.get(date)?.length || 0;
              return (
                <div key={date} style={i === 0 ? { gridColumnStart: offset + 1 } : undefined} aria-current={date === today ? 'date' : undefined}>
                  {count ? (
                    <button
                      type="button"
                      aria-label={date + '，' + count + ' 条回放'}
                      aria-controls="day-replays"
                      aria-pressed={selected === date}
                      onClick={() => setSelected(date)}
                    >
                      {i + 1}
                      <span aria-hidden="true">{Array.from({ length: Math.min(count, 3) }, (_, j) => <i key={j} />)}</span>
                    </button>
                  ) : i + 1}
                </div>
              );
            })}
          </div>
          <p className="archive-hint"><i /> 选择带点的日期查看回放</p>
        </div>
        <div className="archive-sessions" id="day-replays" aria-live="polite">
          <div key={selected || month}>
            <ReplayLinks selected={selected} />
            {!selected && latest && <button type="button" onClick={() => showMonth(latest.slice(0, 7))}>查看最新回放 ↗</button>}
          </div>
        </div>
      </div>
    </section>
  );
  return (
    <>
      <Timeline onCalendar={showMonth} covers={covers} />
      {calendar}
    </>
  );
}
