import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import type { DiaryPhoto as Photo, Gallery } from '../data/content';
import './GalleryAdmin.css';

type Source = NonNullable<Photo['source']>;
type Panel = '照片库' | '首页轮播' | '时光轴封面';
type Picker = { month: string } | { slot: number };
const panels: Panel[] = ['照片库', '首页轮播', '时光轴封面'];
const formats = ['image/jpeg', 'image/png', 'image/webp'];

class GalleryError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

async function request(key: string, body?: Gallery | File): Promise<Gallery> {
  const file = body instanceof File;
  const headers = new Headers({ Authorization: `Bearer ${key}` });
  if (body) headers.set('Content-Type', file ? body.type : 'application/json');
  const response = await fetch(file ? '/api/gallery/upload' : '/api/gallery/admin', {
    method: file ? 'POST' : body ? 'PUT' : 'GET',
    body: file ? body : JSON.stringify(body),
    headers,
    cache: 'no-store',
    credentials: 'omit',
    redirect: 'error',
    signal: AbortSignal.timeout(60000),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok) {
    throw new GalleryError(result?.error || `请求失败（${response.status}）`, response.status);
  }
  if (!Array.isArray(result?.photos) || !Array.isArray(result.hero) || !result.covers
      || !Number.isInteger(result.version)) {
    throw new GalleryError('返回的照片数据不完整，请重新加载。', 502);
  }
  return result;
}

function move<T>(items: T[], from: number, to: number) {
  const next = [...items];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

function uses(gallery: Gallery, id: string) {
  const labels = gallery.hero.includes(id) ? ['首页轮播'] : [];
  for (const [month, cover] of Object.entries(gallery.covers)) {
    if (id === cover) labels.push(`${month} 封面`);
  }
  return labels;
}

function matches(photo: Photo, text: string) {
  const query = text.trim().toLowerCase();
  return [photo.caption, photo.source?.title, photo.source?.date, photo.id]
    .some(value => value?.toLowerCase().includes(query));
}

function checkPhoto({ caption, source }: Photo) {
  if (!caption.trim()) return '请填写照片标题。';
  if (!source) return;
  if (!source.title.trim() || !source.date || !source.url.trim()) {
    return '请补全来源标题、日期和链接，或移除来源信息。';
  }
  let url: URL;
  try {
    url = new URL(source.url);
  } catch {
    return '请填写以 https:// 开头的有效来源链接。';
  }
  if (!/^https:\/\//i.test(source.url.trim())) {
    return '请填写以 https:// 开头的有效来源链接。';
  }
  if (url.username || url.password) return '请移除来源链接里的账号和密码。';
  if (source.second !== undefined && (!Number.isFinite(source.second) || source.second < 0)) {
    return '视频时间需填写大于或等于 0 的秒数。';
  }
}

function Overlay({ title, close, children }: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);
  return (
    <dialog className="ga-dialog" ref={dialog} aria-labelledby="ga-dialog-title"
      onCancel={event => { event.preventDefault(); close(); }}>
      <div className="ga-dialog-head">
        <h2 id="ga-dialog-title">{title}</h2>
        <button type="button" aria-label="关闭" className="ga-close" onClick={close}>×</button>
      </div>
      {children}
    </dialog>
  );
}

function SourceFields({ source, update }: { source?: Source; update: (value?: Source) => void }) {
  if (!source) {
    return <button type="button" className="ga-add-source"
      onClick={() => update({ url: '', title: '', date: '', kind: '其他' })}>＋ 添加来源信息</button>;
  }
  return (
    <div className="ga-source">
      <div className="ga-row">
        <strong>来源信息</strong>
        <button type="button" className="ga-link" onClick={() => update()}>移除来源</button>
      </div>
      <label>来源标题<input value={source.title} maxLength={200} required
        onChange={e => update({ ...source, title: e.target.value })} /></label>
      <label>来源链接<input type="url" value={source.url} maxLength={2048}
        required placeholder="https://" onChange={e => update({ ...source, url: e.target.value })} /></label>
      <div className="ga-source-meta">
        <label>日期<input type="date" value={source.date} required
          onChange={e => update({ ...source, date: e.target.value })} /></label>
        <label>类型<select value={source.kind}
          onChange={e => update({ ...source, kind: e.target.value })}>
          <option>投稿</option><option>回放</option><option>其他</option>
        </select></label>
        <label>秒数（选填）<input type="number" step="any" min={0} value={source.second ?? ''}
          onChange={e => update({ ...source, second: e.target.value ? Number(e.target.value) : undefined })} /></label>
      </div>
    </div>
  );
}

function PhotoPicker({ gallery, picker, choose, close }: {
  gallery: Gallery;
  picker: Picker;
  choose: (id: string) => void;
  close: () => void;
}) {
  const [query, setQuery] = useState('');
  const title = 'month' in picker ? `更换 ${picker.month} 封面` : '选择首页轮播照片';
  const available = gallery.photos.filter(photo => photo.published && matches(photo, query)
    && ('month' in picker ? photo.id !== gallery.covers[picker.month] : !gallery.hero.includes(photo.id)));
  return (
    <Overlay title={title} close={close}>
      <div className="ga-picker">
        <input type="search" value={query} placeholder="搜索已上架照片" aria-label="搜索已上架照片"
          onChange={e => setQuery(e.target.value)} />
        {available.length ? <div className="ga-grid">
          {available.map(photo => <button type="button" key={photo.id} className="ga-tile"
            onClick={() => choose(photo.id)}>
            <img loading="lazy" src={photo.thumbSrc} alt="" style={{ objectPosition: photo.objectPosition }} />
            <span>{photo.caption}</span>
          </button>)}
        </div> : <p className="ga-empty">{query ? '没有匹配的照片' : '请先在照片库上架其他照片。'}</p>}
      </div>
    </Overlay>
  );
}

export function GalleryAdmin() {
  const key = useRef('');
  const fileInput = useRef<HTMLInputElement>(null);
  const [saved, setSaved] = useState<Gallery>();
  const [gallery, setGallery] = useState<Gallery>();
  const [panel, setPanel] = useState<Panel>('照片库');
  const [filter, setFilter] = useState('全部');
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<string>();
  const [picker, setPicker] = useState<Picker>();
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [conflict, setConflict] = useState(false);
  const dirty = JSON.stringify(saved) !== JSON.stringify(gallery);

  useEffect(() => {
    if (!dirty && !busy) return;
    const guard = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = true;
    };
    window.addEventListener('beforeunload', guard);
    return () => window.removeEventListener('beforeunload', guard);
  }, [dirty, busy]);

  function reset(data?: Gallery) {
    setSaved(data);
    setGallery(data);
    setConflict(false);
    setError('');
    setNotice('');
    setEditing(undefined);
    setPicker(undefined);
  }

  function logout() {
    if (dirty && !window.confirm('有未保存的修改，确定放弃并退出吗？')) return;
    key.current = '';
    reset();
    setQuery('');
    setFilter('全部');
    setPanel('照片库');
  }

  async function perform(label: string, action: () => Promise<void>) {
    if (busy) return;
    setBusy(label);
    setError('');
    setNotice('');
    try {
      await action();
    } catch (e) {
      if (e instanceof GalleryError && e.status === 409) setConflict(true);
      setError(e instanceof GalleryError ? e.message : '连接中断，请检查网络后重试。');
    } finally {
      setBusy('');
    }
  }

  function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const input = event.currentTarget.elements.namedItem('accessKey') as HTMLInputElement;
    const value = input.value.trim();
    input.value = '';
    if (!value) return setError('请输入管理密钥。');
    void perform('验证中…', async () => {
      const data = await request(value);
      key.current = value;
      reset(data);
    });
  }

  function reload() {
    if (dirty && !window.confirm('加载最新版本会放弃本页未保存的修改，确定继续吗？')) return;
    void perform('加载中…', async () => reset(await request(key.current)));
  }

  function change(data: Gallery) {
    setError('');
    setNotice('');
    setGallery(data);
  }

  function openEditor(id: string) {
    setError('');
    setNotice('');
    setEditing(id);
  }

  function save() {
    if (!gallery || !dirty || conflict) return;
    const invalid = gallery.photos.find(checkPhoto);
    if (invalid) {
      setEditing(invalid.id);
      setError(checkPhoto(invalid)!);
      return;
    }
    void perform('保存中…', async () => {
      reset(await request(key.current, gallery));
      setNotice('更改已保存');
    });
  }

  function upload(files: File[]) {
    if (!files.length || dirty || conflict) return;
    void perform('上传中…', async () => {
      const failures: string[] = [];
      let count = 0;
      for (const [i, file] of files.entries()) {
        setBusy(`上传中 ${i + 1}/${files.length}`);
        if (!formats.includes(file.type) || file.size > 8 * 1024 * 1024 || !file.size) {
          failures.push(`${file.name} 无法上传，请选择 8 MiB 以内的 JPG、PNG 或 WebP。`);
          continue;
        }
        try {
          const data = await request(key.current, file);
          reset(data);
          count++;
          setFilter('草稿');
          setQuery('');
        } catch (e) {
          if (!(e instanceof GalleryError) || ![400, 413, 415, 422].includes(e.status)) {
            if (e instanceof GalleryError && e.status === 409) setConflict(true);
            const reason = e instanceof GalleryError ? e.message : '网络连接中断，请先刷新确认上传结果。';
            failures.push(`${file.name} ${reason} 已暂停后续上传。`);
            break;
          }
          failures.push(`${file.name} ${e.message}`);
        }
      }
      if (count) setNotice(`${count} 张照片已存为草稿`);
      if (failures.length) setError(failures.join(' '));
    });
  }

  const brand = <div className="ga-brand"><img src="/favicon.svg" alt="" />果子园</div>;
  if (!gallery) {
    return (
      <main className="ga ga-login">
        <form onSubmit={login} autoComplete="off">
          {brand}
          <h1>照片管理</h1>
          <label>管理密钥<input type="password" name="accessKey" required autoComplete="off"
            placeholder="请输入独立管理密钥" disabled={!!busy} /></label>
          {error && <p role="alert" className="ga-error">{error}</p>}
          <button className="ga-button ga-primary" disabled={!!busy}>{busy || '进入管理页'}</button>
          <a href="/">返回首页</a>
        </form>
      </main>
    );
  }

  const { photos, hero, covers } = gallery;
  const months = Object.keys(covers).sort();
  const published = photos.filter(p => p.published).length;
  const visible = photos.filter(p => (filter === '全部' || p.published === (filter === '已上架'))
    && matches(p, query));
  const index = photos.findIndex(photo => photo.id === editing);
  const selected = photos[index];
  const assigned = selected ? uses(gallery, selected.id) : [];
  const update = (patch: Partial<Photo>) => change({
    ...gallery, photos: photos.map(p => p.id === editing ? { ...p, ...patch } : p),
  });
  const choose = (id: string) => {
    if (!picker) return;
    if ('month' in picker) change({ ...gallery, covers: { ...covers, [picker.month]: id } });
    else {
      const next = [...hero];
      next[picker.slot] = id;
      change({ ...gallery, hero: next });
    }
    setPicker(undefined);
  };

  const status = <span className="ga-status" data-dirty={dirty} role="status">
    {busy || (dirty ? '有未保存的修改' : '已保存')}
  </span>;
  const submit = <button type="button" className="ga-button ga-primary" disabled={!!busy || !dirty || conflict}
    onClick={save}>保存更改</button>;
  const feedback = <>
    {notice && <p className="ga-notice" role="status">{notice}</p>}
    {conflict ? <div className="ga-error ga-row" role="alert">
      <span>照片库已有更新，本页修改仍保留。请核对后加载最新版本。</span>
      <button type="button" className="ga-link" disabled={!!busy} onClick={reload}>加载最新版本</button>
    </div> : error && <p className="ga-error" role="alert">{error}</p>}
  </>;

  return (
    <main className="ga">
      <header className="ga-header">
        <div className="ga-wrap">
          {brand}<h1>照片管理</h1>
          <div className="ga-actions">
            {status}
            <button type="button" className="ga-link" disabled={!!busy} onClick={() => {
              if (!dirty || conflict) return reload();
              if (window.confirm('放弃全部未保存的修改吗？')) reset(saved);
            }}>{dirty && !conflict ? '撤销更改' : '刷新'}</button>
            {submit}
          </div>
          <button type="button" className="ga-link ga-logout" disabled={!!busy} onClick={logout}>退出</button>
        </div>
      </header>
      <fieldset className="ga-wrap ga-body" disabled={!!busy}>
        <nav className="ga-tabs" aria-label="照片管理">
          {panels.map((name, i) => <button type="button" key={name}
            aria-current={panel === name ? 'page' : undefined} onClick={() => setPanel(name)}>
            {name}<span>{[photos.length, hero.length, months.length][i]}</span>
          </button>)}
        </nav>
        {!selected && feedback}
        {panel === '照片库' && <>
          <div className="ga-toolbar">
            <div className="ga-filters">
              {['全部', '已上架', '草稿'].map((name, i) => <button type="button" key={name}
                aria-pressed={filter === name} onClick={() => setFilter(name)}>
                {name} {[photos.length, published, photos.length - published][i]}
              </button>)}
            </div>
            <input type="search" aria-label="搜索照片" placeholder="搜索标题或日期"
              value={query} onChange={e => setQuery(e.target.value)} />
            <input type="file" ref={fileInput} multiple accept={formats.join(',')} hidden
              onChange={e => { upload(Array.from(e.target.files ?? [])); e.target.value = ''; }} />
            <button type="button" className="ga-button ga-upload" onClick={() => {
              if (dirty || conflict) return setError('请先保存更改或撤销修改，再上传照片。');
              fileInput.current?.click();
            }}>＋ 上传照片</button>
          </div>
          <p className="ga-help">可多选 JPG、PNG、WebP，单张 ≤ 8 MiB。上传后存为草稿。草稿和下架照片仍可通过图片直链访问。</p>
          <div className="ga-grid">
            {visible.map(photo => {
              const badges = uses(gallery, photo.id);
              return <button type="button" key={photo.id} className="ga-tile"
                onClick={() => openEditor(photo.id)}>
                <img loading="lazy" src={photo.thumbSrc} alt="" style={{ objectPosition: photo.objectPosition }} />
                {!photo.published && <em>草稿</em>}
                {!!badges.length && <em>{badges[0]}{badges.length > 1 && ` +${badges.length - 1}`}</em>}
                <span>{photo.caption || '未命名照片'}</span>
              </button>;
            })}
          </div>
          {!visible.length && <p className="ga-empty">{query ? '没有匹配的照片' : '这里还没有照片'}</p>}
        </>}
        {panel === '首页轮播' && <>
          <div className="ga-row ga-toolbar">
            <p>按以下顺序轮播，至少保留一张。</p>
            <button type="button" className="ga-button ga-upload" disabled={published === hero.length}
              onClick={() => setPicker({ slot: hero.length })}>＋ 添加照片</button>
          </div>
          <ol className="ga-hero">
            {hero.map((id, slot) => {
              const photo = photos.find(item => item.id === id)!;
              return <li key={id}>
                <span>{slot + 1}</span>
                <img src={photo.thumbSrc} alt="" style={{ objectPosition: photo.objectPosition }} />
                <strong>{photo.caption}</strong>
                <div>
                  <button type="button" disabled={!slot} onClick={() =>
                    change({ ...gallery, hero: move(hero, slot, slot - 1) })}>上移</button>
                  <button type="button" disabled={slot === hero.length - 1} onClick={() =>
                    change({ ...gallery, hero: move(hero, slot, slot + 1) })}>下移</button>
                  <button type="button" disabled={published === hero.length}
                    onClick={() => setPicker({ slot })}>更换</button>
                  <button type="button" disabled={hero.length === 1} onClick={() =>
                    change({ ...gallery, hero: hero.filter(item => item !== id) })}>移除</button>
                </div>
              </li>;
            })}
          </ol>
        </>}
        {panel === '时光轴封面' && <div className="ga-covers">
          {months.map(month => {
            const photo = photos.find(p => p.id === covers[month])!;
            return <button type="button" key={month} className="ga-tile" onClick={() => setPicker({ month })}>
              <img src={photo.gridSrc} alt="" style={{ objectPosition: photo.objectPosition }} />
              <span>{photo.caption}</span>
              <div className="ga-row"><strong>{month}</strong>更换封面</div>
            </button>;
          })}
        </div>}
      </fieldset>
      {picker && <PhotoPicker gallery={gallery} picker={picker} choose={choose}
        close={() => setPicker(undefined)} />}
      {selected && <Overlay title="编辑照片" close={() => { if (!busy) setEditing(undefined); }}>
        <div className="ga-editor">
          <img className="ga-preview" src={selected.gridSrc} alt={selected.caption} />
          <fieldset disabled={!!busy}>
            <label>照片标题<input maxLength={120} required value={selected.caption}
              onChange={e => update({ caption: e.target.value })} /></label>
            <div className="ga-row">
              <label>展馆顺序<select value={index} onChange={e =>
                change({ ...gallery, photos: move(photos, index, Number(e.target.value)) })}>
                {photos.map((p, i) => <option value={i} key={p.id}>第 {i + 1} 位</option>)}
              </select></label>
              <div className="ga-publication">{selected.published ? '已上架' : '草稿'}
                <button type="button" className="ga-button" disabled={!!assigned.length}
                  onClick={() => update({ published: !selected.published })}>
                  {selected.published ? '下架' : '上架'}
                </button>
              </div>
            </div>
            {!!assigned.length && <p className="ga-usage">用于{assigned.join('、')}，请先更换再下架。</p>}
            <SourceFields source={selected.source} update={source => update({ source })} />
          </fieldset>
        </div>
        <footer className="ga-dialog-footer">
          {feedback}
          <div className="ga-actions">
            {status}
            <button type="button" className="ga-link" disabled={!!busy}
              onClick={() => setEditing(undefined)}>返回列表</button>
            {submit}
          </div>
        </footer>
      </Overlay>}
    </main>
  );
}
