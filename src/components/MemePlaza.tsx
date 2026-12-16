import { useEffect, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react';
import { content, type Meme } from '../data/content';
import { useNearScreen } from '../hooks/useReveal';
import './MemePlaza.css';

interface SharedMeme {
  id: string;
  url: string;
  top: string;
  bottom: string;
  ts: number;
}

interface Pending {
  dataUrl: string;
  blob: Blob;
  mime: string;
  top: string;
  bottom: string;
}

interface Card extends Meme {
  key: string;
}

const TOKENS_KEY = 'guoziyuan.memeTokens.v1';
const PAGE_SIZE = 12;

function loadTokens(): Record<string, string> {
  try {
    const existing = JSON.parse(localStorage.getItem(TOKENS_KEY) || '{}');
    return existing && typeof existing === 'object' ? existing : {};
  } catch {
    return {};
  }
}
function saveTokens(t: Record<string, string>) {
  try {
    localStorage.setItem(TOKENS_KEY, JSON.stringify(t));
  } catch {
    // The current session still retains deletion controls in memory.
  }
}

/* ---------- 图片处理：GIF ≤8MB 原样保留，其余压到 1200px 内 ---------- */
function readAsDataURL(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as string);
    r.onerror = reject;
    r.readAsDataURL(blob);
  });
}

async function processFile(file: File): Promise<{ blob: Blob; dataUrl: string; mime: string }> {
  if (!['image/png', 'image/jpeg', 'image/gif', 'image/webp'].includes(file.type)) {
    throw new Error('请选择 JPG、PNG、WebP 或 GIF 图片');
  }
  if (file.type === 'image/gif') {
    if (file.size > 8 * 1024 * 1024) throw new Error(`「${file.name}」超过 8MB，动图会被压坏，已跳过`);
    return { blob: file, dataUrl: await readAsDataURL(file), mime: 'image/gif' };
  }
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('图片读取失败，请重新选择'));
      el.src = url;
    });
    const scale = Math.min(1, 1200 / Math.max(img.width, img.height));
    if (scale === 1 && file.size <= 8 * 1024 * 1024) {
      return { blob: file, dataUrl: await readAsDataURL(file), mime: file.type };
    }
    const w = Math.max(1, Math.round(img.width * scale));
    const h = Math.max(1, Math.round(img.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    canvas.getContext('2d')!.drawImage(img, 0, 0, w, h);
    const mime = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, mime, 0.87));
    if (!blob || blob.size > 8 * 1024 * 1024) throw new Error('图片压缩失败，请换一张试试');
    return { blob, dataUrl: await readAsDataURL(blob), mime };
  } finally {
    URL.revokeObjectURL(url);
  }
}

function retryMessage(header: string | null, fallback: string) {
  const seconds = Number(header);
  if (!Number.isFinite(seconds) || seconds <= 0) return fallback;
  const wait = seconds < 60 ? `${seconds} 秒` : `${Math.ceil(seconds / 60)} 分钟`;
  return `操作频繁，请在 ${wait} 后重试`;
}

function uploadOne(p: Pending, onProgress: (n: number) => void): Promise<SharedMeme & { deleteToken: string }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/memes');
    xhr.setRequestHeader('Content-Type', p.mime);
    xhr.setRequestHeader('X-Meme-Top', encodeURIComponent(p.top.trim()));
    xhr.setRequestHeader('X-Meme-Bottom', encodeURIComponent(p.bottom.trim()));
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
    xhr.onload = () => {
      try {
        const j = JSON.parse(xhr.responseText);
        if (xhr.status === 201) resolve(j);
        else if (xhr.status === 429) reject(new Error(retryMessage(xhr.getResponseHeader('Retry-After'), j.error)));
        else reject(new Error(j.error || `HTTP ${xhr.status}`));
      } catch {
        reject(new Error('响应解析失败'));
      }
    };
    xhr.timeout = 60000;
    xhr.onerror = () => reject(new Error('连接失败，请检查网络'));
    xhr.ontimeout = () => reject(new Error('上传超时，请先查看广场，避免重复上架'));
    xhr.send(p.blob);
  });
}

const official = content.memes.map((m, index): Card => ({ ...m, key: 'b' + index }));
const count = (n: number) => String(n).padStart(2, '0');

// 按钮保持原位，只移动相纸，避免边缘反复触发悬停。
function followPointer(event: PointerEvent<HTMLButtonElement>) {
  if (event.pointerType !== 'mouse') return;
  const button = event.currentTarget;
  const bounds = button.getBoundingClientRect();
  button.style.setProperty('--pull-x', String((event.clientX - bounds.left) / bounds.width - .5));
  button.style.setProperty('--pull-y', String((event.clientY - bounds.top) / bounds.height - .5));
}

function SymbolIcon({ kind }: { kind: 'add' | 'upload' | 'right' | 'left' | 'expand' | 'close' | 'save' }) {
  const paths = {
    add: 'M4 12h16 M12 4v16',
    upload: 'M12 16V3 M6 9l6-6 6 6 M4 14v6h16v-6',
    right: 'M3 12h18 M14 5l7 7-7 7',
    left: 'M21 12H3 M10 5l-7 7 7 7',
    expand: 'M4 20L20 4 M7 4h13v13',
    close: 'M5 5l14 14 M5 19L19 5',
    save: 'M12 3v13 M6 10l6 6 6-6 M4 20h16',
  };
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.65" fill="none" aria-hidden="true">
      <path d={paths[kind]} />
    </svg>
  );
}

function Picture({ card, thumbnail = false, near = true }: { card: Card; thumbnail?: boolean; near?: boolean }) {
  const poster = useRef<HTMLCanvasElement>(null);
  const preview = thumbnail && card.preview;
  const src = preview || card.src;
  const gif = /\.gif$|^data:image\/gif/i.test(src);
  return (
    <span className="mc-frame">
      <img
        src={near ? src : undefined}
        alt={card.top || card.bottom || '果子表情包'}
        loading={thumbnail ? 'lazy' : 'eager'}
        decoding="async"
        onLoad={({ currentTarget: image }) => {
          const canvas = poster.current;
          if (!canvas) return;
          // Draw the first GIF frame for still thumbnails and reduced motion.
          const scale = Math.min(1, 820 / Math.max(image.naturalWidth, image.naturalHeight));
          canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
          canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
          canvas.getContext('2d')?.drawImage(image, 0, 0, canvas.width, canvas.height);
        }}
      />
      {preview && <span className="mc-motion" aria-hidden="true"
        style={{ '--animation-src': `url("${card.src}")` } as CSSProperties} />}
      {gif && thumbnail && <canvas ref={poster} aria-hidden="true" />}
      {card.top && <span className="mc-top">{card.top}</span>}
      {card.bottom && <span className="mc-bottom">{card.bottom}</span>}
    </span>
  );
}

function Modal({ title, onDismiss, children, busy, onMove }: {
  title: string;
  onDismiss: () => void;
  children: ReactNode;
  busy: boolean;
  onMove?: (direction: number) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const modal = ref.current!;
    modal.showModal();
    return () => modal.close();
  }, []);

  return (
    <dialog
      className="mc-modal"
      aria-label={title}
      ref={ref}
      onClick={(e) => { if (e.target === e.currentTarget && !busy) onDismiss(); }}
      onCancel={(e) => { e.preventDefault(); if (!busy) onDismiss(); }}
      onKeyDown={(e) => {
        if (e.key === 'ArrowLeft') onMove?.(-1);
        if (e.key === 'ArrowRight') onMove?.(1);
      }}
    >
      <div className="mc-panel">
        <div className="mc-toolbar">
          <h3>{title}</h3>
          <button className="mc-circle" disabled={busy} aria-label="关闭" onClick={onDismiss}><SymbolIcon kind="close" /></button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

function Viewer({ cards, initial, mine, onDismiss, onDelete }: {
  cards: Card[];
  initial: number;
  mine: Record<string, string>;
  onDismiss: () => void;
  onDelete: (id: string) => void;
}) {
  const [index, setIndex] = useState(initial);
  const card = cards[index];
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const move = (direction: number) => {
    if (busy) return;
    setIndex((i) => (i + direction + cards.length) % cards.length);
    setConfirming(false);
    setError('');
  };

  async function remove() {
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/memes/' + card.key, {
        method: 'DELETE', headers: { 'X-Delete-Token': mine[card.key] }, signal: AbortSignal.timeout(20000),
      });
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        if (response.status === 429) throw new Error(retryMessage(response.headers.get('Retry-After'), body?.error || '请稍后重试'));
        throw new Error(body?.error || '删除失败，请稍后重试');
      }
      onDelete(card.key);
    } catch (e) {
      setError(e instanceof TypeError || e instanceof DOMException ? '网络异常，请稍后重试' : (e as Error).message);
      setBusy(false);
    }
  }

  return (
    <Modal title={'查看表情包 · ' + count(index + 1) + ' / ' + count(cards.length)} busy={busy} onDismiss={onDismiss} onMove={move}>
      <div className="mc-view">
        <Picture key={card.key} card={card} />
      </div>
      <div className="mc-toolbar mc-view-tools">
        {cards.length > 1 && (
          <div className="mc-group">
            <button className="mc-circle" aria-label="上一张" disabled={busy} onClick={() => move(-1)}><SymbolIcon kind="left" /></button>
            <button className="mc-circle" aria-label="下一张" disabled={busy} onClick={() => move(1)}><SymbolIcon kind="right" /></button>
          </div>
        )}
        {mine[card.key] && !confirming && <button className="mc-danger" onClick={() => setConfirming(true)}>删除</button>}
        <a className="mc-cta" href={card.src} download={'guozi-meme-' + card.key}><SymbolIcon kind="save" />保存原图</a>
      </div>
      {confirming && (
        <div className="mc-toolbar mc-confirm">
          确认删除这张表情包？
          <div className="mc-group">
            <button disabled={busy} onClick={() => setConfirming(false)}>取消</button>
            <button className="mc-danger" disabled={busy} onClick={remove}>{busy ? '删除中…' : '确认删除'}</button>
          </div>
        </div>
      )}
      {error && <p className="mc-danger" role="alert">{error}</p>}
    </Modal>
  );
}

function Uploader({ initial, onDismiss, onSaved }: {
  initial: File[];
  onDismiss: () => void;
  onSaved: (saved: SharedMeme & { deleteToken: string }) => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<Pending[]>([]);
  const [processing, setProcessing] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState('');
  const busy = processing || progress !== null;

  async function prepare(files: File[]) {
    if (!files.length) return;
    setProcessing(true);
    setError('');
    const next: Pending[] = [];
    const room = 12 - pending.length;
    if (files.length > room) setError('每批最多编辑 12 张，超出的图片已跳过');
    for (const file of files.slice(0, room)) {
      try {
        next.push({ ...await processFile(file), top: '', bottom: '' });
      } catch (e) {
        setError((e as Error).message || '图片读取失败');
      }
    }
    setPending((old) => [...old, ...next]);
    setProcessing(false);
  }

  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    prepare(initial);
  }, []);

  async function submit() {
    setProgress(0);
    setError('');
    let finished = 0;
    try {
      for (const p of pending) {
        const saved = await uploadOne(p, (f) => setProgress((finished + f) / pending.length));
        onSaved(saved);
        finished++;
        setPending((queue) => queue.slice(1));
      }
      onDismiss();
    } catch (e) {
      const note = finished ? '已上架 ' + finished + ' 张。' : '';
      setError(note + ((e as Error).message || '上架失败') + '。剩余图片已保留。');
    } finally {
      setProgress(null);
    }
  }

  return (
    <Modal title="上传表情包" onDismiss={onDismiss} busy={busy}>
      <p className="mc-guide">上架后所有人可见。支持 JPG、PNG、WebP 和 GIF，单张上限 8 MB。每分钟最多 2 张，24 小时内最多 15 张。</p>
      <input hidden ref={fileRef} type="file" multiple accept="image/jpeg,image/png,image/webp,image/gif" onChange={(e) => {
        prepare(Array.from(e.target.files || []));
        e.target.value = '';
      }} />
      <div
        className="mc-edit"
        data-over={dragging}
        onDragOver={(e) => { e.preventDefault(); if (!busy) setDragging(true); }}
        onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false); }}
        onDrop={(e) => { e.preventDefault(); e.stopPropagation(); setDragging(false); if (!busy) prepare(Array.from(e.dataTransfer.files)); }}
      >
        {pending.map((p, i) => (
          <div key={i} className="mc-row">
            <Picture card={{ ...p, key: String(i), src: p.dataUrl }} />
            <div>
              {(['top', 'bottom'] as const).map((position) => {
                const label = position === 'top' ? '上方字幕' : '下方字幕';
                return (
                  <input
                    key={position}
                    type="text"
                    aria-label={'第 ' + (i + 1) + ' 张' + label}
                    disabled={busy}
                    maxLength={12}
                    placeholder={label + '（选填）'}
                    value={p[position]}
                    onChange={(e) => {
                      const text = e.target.value;
                      setPending((queue) => queue.map((item, j) => i === j ? { ...item, [position]: text } : item));
                    }}
                  />
                );
              })}
            </div>
            <button className="mc-circle" aria-label={'移除第 ' + (i + 1) + ' 张'} onClick={() => setPending((queue) => queue.filter((_, j) => i !== j))} disabled={busy}><SymbolIcon kind="close" /></button>
          </div>
        ))}
        {pending.length < 12 && (
          <button disabled={busy} className="mc-drop" onClick={() => fileRef.current?.click()}>
            <SymbolIcon kind="add" />{processing ? '正在准备图片…' : '选择图片或拖到这里'}
          </button>
        )}
      </div>
      {error && <p role="alert" className="mc-danger">{error}</p>}
      {progress !== null && <progress value={progress} max="1" aria-label="上传进度" />}
      {pending.length > 0 && (
        <div className="mc-toolbar mc-submit">
          <button disabled={busy} onClick={() => { setError(''); setPending([]); }}>清空</button>
          <button disabled={busy} className="mc-cta" onClick={submit}>
            {progress !== null ? '上架中 ' + Math.round(progress * 100) + '%' : '公开上架 ' + pending.length + ' 张'}
          </button>
        </div>
      )}
    </Modal>
  );
}

export function MemePlaza() {
  const [section, near] = useNearScreen<HTMLElement>();
  const [community, setCommunity] = useState(false);
  const [page, setPage] = useState(1);
  const [data, setData] = useState<{ cards: Card[]; total: number } | null>(null);
  const [failed, setFailed] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [viewing, setViewing] = useState<number | null>(null);
  const [upload, setUpload] = useState<File[] | null>(null);
  const [mine, setMine] = useState(loadTokens);
  const savedMine = useRef(mine);
  const [notice, setNotice] = useState('');
  const [dragging, setDragging] = useState(false);
  const header = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!community || upload) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      controller.abort();
      setFailed(true);
    }, 15000);
    async function load() {
      try {
        const res = await fetch('/api/memes?page=' + page + '&size=' + PAGE_SIZE, { signal: controller.signal });
        if (!res.ok) throw new Error();
        const result: { items: SharedMeme[]; total: number } = await res.json();
        if (controller.signal.aborted) return;
        const last = Math.max(1, Math.ceil(result.total / PAGE_SIZE));
        if (page > last) { setPage(last); return; }
        const cards = result.items.map(({ id, url, top, bottom }) => ({ key: id, src: url, top, bottom }));
        setData({ cards, total: result.total });
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      } finally {
        window.clearTimeout(timer);
      }
    }
    setFailed(false);
    setData(null);
    load();
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [community, page, refresh, upload]);

  function updateMine(id: string, token?: string) {
    const updated = { ...loadTokens(), ...savedMine.current };
    if (token) updated[id] = token;
    else delete updated[id];
    savedMine.current = updated;
    saveTokens(updated);
    setMine(updated);
  }

  const cards = community ? data?.cards || [] : official;
  const total = data ? Math.ceil(data.total / PAGE_SIZE) : 0;
  function changePage(value: number) {
    setPage(value);
    if (header.current && header.current.getBoundingClientRect().top < 0) header.current.scrollIntoView({ block: 'start' });
  }

  return (
    <section
      ref={section}
      id="memes"
      className="mc"
      aria-labelledby="mc-title"
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return;
        e.preventDefault();
        if (!upload && viewing === null) setDragging(true);
      }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false); }}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        if (!upload && viewing === null && e.dataTransfer.files.length) setUpload(Array.from(e.dataTransfer.files));
      }}
    >
      <div className="wrap">
        <div className="mc-heading" ref={header}>
          <div>
            <p className="mc-label"><span>06</span> / MEME CLUB</p>
            <h2 id="mc-title">表情包广场</h2>
          </div>
          <div className="mc-tabs" role="group" aria-label="表情包分类">
            <button aria-pressed={!community} onClick={() => { setCommunity(false); setNotice(''); }}>官方出品<sup>{count(official.length)}</sup></button>
            <button aria-pressed={community} onClick={() => { setCommunity(true); setNotice(''); }}>大家上传{community && data && <sup>{count(data.total)}</sup>}</button>
          </div>
          <button className="mc-cta" onClick={() => { setUpload([]); setNotice(''); }}><SymbolIcon kind="upload" />上传表情包</button>
        </div>
        {notice && <p className="mc-notice" role="status">{notice}</p>}
        {community && !data ? (
          <div className="mc-placeholder" role="status">
            {failed ? <>暂时无法加载大家上传的表情包。<button onClick={() => setRefresh((n) => n + 1)}>重试</button></> : '正在加载…'}
          </div>
        ) : cards.length === 0 ? (
          <div className="mc-placeholder">还没有公开投稿。<button onClick={() => setUpload([])}>上传第一张</button></div>
        ) : (
          <div key={community ? page : 'official'} className="mc-grid" data-official={!community}>
            {cards.map((card, i) => (
              <button
                key={card.key}
                className="mc-shot"
                onPointerMove={followPointer}
                onClick={() => setViewing(i)}
                aria-label={'查看表情包 ' + (i + 1) + ' ' + (card.top || '') + (card.bottom || '')}
              >
                <span className="mc-print">
                  <Picture card={card} thumbnail near={near} />
                  {mine[card.key] ? <span className="mc-tag">我的</span> : !card.top && /\.gif$/i.test(card.src) && <span className="mc-tag">GIF</span>}
                  {!card.top && <span className="mc-enlarge"><SymbolIcon kind="expand" /></span>}
                </span>
              </button>
            ))}
          </div>
        )}
        {community && total > 1 && (
          <nav className="mc-pages" aria-label="表情包分页">
            <button aria-label="上一页" onClick={() => changePage(page - 1)} disabled={page === 1}><SymbolIcon kind="left" /></button>
            {Array.from({ length: Math.min(total, 5) }, (_, i) => Math.max(1, Math.min(page - 2, total - 4)) + i).map((n) => (
              <button key={n} aria-current={page === n ? 'page' : undefined} onClick={() => changePage(n)}>{n}</button>
            ))}
            <button aria-label="下一页" onClick={() => changePage(page + 1)} disabled={page === total}><SymbolIcon kind="right" /></button>
          </nav>
        )}
      </div>
      {dragging && <div className="mc-curtain">松开图片，编辑字幕</div>}
      {upload && <Uploader initial={upload} onDismiss={() => setUpload(null)} onSaved={({ id, deleteToken }) => {
        updateMine(id, deleteToken);
        setCommunity(true);
        setPage(1);
        setNotice('上架成功，所有人都能看到你的表情包了。');
      }} />}
      {viewing !== null && <Viewer cards={cards} initial={viewing} mine={mine} onDismiss={() => setViewing(null)} onDelete={(id) => {
        updateMine(id);
        setViewing(null);
        setRefresh((n) => n + 1);
        setNotice('表情包已删除。');
      }} />}
    </section>
  );
}
