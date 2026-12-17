import { useEffect, useState, type FormEvent } from 'react';
import type { Gallery } from '../data/content';
import { Signature } from './Signature';

const paths = {
  照片库: 'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2ZM3 17l5-5 4 4 5-6 4 4M9 8a1.5 1.5 0 1 1-3 0 1.5 1.5 0 1 1 3 0Z',
  首页轮播: 'M6 6q0-2 2-2h8q2 0 2 2v12q0 2-2 2H8q-2 0-2-2ZM2 7v10M22 7v10M11 10l3 2-3 2Z',
  时光轴封面: 'M3 8a10 10 0 1 1 0 8M3 3v5h5M12 7v5l4 2',
  账号设置: 'M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM4 21a8 7 0 0 1 16 0',
  退出: 'M10 4H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h5M9 12h12m-5-5 5 5-5 5',
  前台: 'M14 4h6v6m0-6-10 10m0-10H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4',
  菜单: 'M3 5h18M3 12h18M3 19h18',
  搜索: 'M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 1 1 13 0ZM15 15l6 6',
  上传: 'M12 16V3m-5 5 5-5 5 5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4',
  关闭: 'M5 5l14 14M19 5 5 19',
  密码: 'M5 10h14v11H5ZM8 10V7a4 4 0 0 1 8 0v3M12 14v3',
  显示: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z',
  隐藏: 'M3 3l18 18M5 7q-2 2-3 5s4 7 10 7q2 0 4-1M9 5.5Q10 5 12 5c6 0 10 7 10 7q-1 2-3 4M10 10a3 3 0 0 0 4 4',
};

export function Icon({ name }: { name: keyof typeof paths }) {
  return <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none"
    stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
    <path d={paths[name]} />
  </svg>;
}

export function AdminBrand() {
  return <div className="ga-brand"><img src="/favicon.svg" alt="" />果子园</div>;
}

function PasswordField({ name, label }: { name: string; label: string }) {
  const [show, setShow] = useState(false);
  const creating = name === 'newPassword' || name === 'confirmPassword';
  return (
    <div className="ga-password">
      <label>{label}
        <input name={name} type={show ? 'text' : 'password'} required
          autoComplete={creating ? 'new-password' : 'current-password'}
          placeholder={name === 'newPassword' ? '12 至 128 个字符' : `请输入${label}`} />
      </label>
      <button type="button" aria-label={show ? `隐藏${label}` : `显示${label}`}
        onClick={() => setShow(!show)}><Icon name={show ? '隐藏' : '显示'} /></button>
    </div>
  );
}

export function AdminLogin({ busy, error, notice, onSubmit }: {
  busy: string;
  error: string;
  notice: string;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  const [portrait, setPortrait] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    // 仅使用已发布的首张轮播图，图库不可用时仍可进入后台。
    fetch('/api/gallery', { signal: controller.signal })
      .then(response => response.json())
      .then((data: Gallery) => {
        const cover = data.photos.find(photo => photo.id === data.hero[0]);
        if (cover) setPortrait(cover.src);
      }).catch(() => {});
    return () => controller.abort();
  }, []);

  return (
    <main className="ga ga-login">
      <div className="ga-login-panel">
        <div className="ga-login-cover" aria-hidden="true">
          {portrait && <div className="ga-print"><img src={portrait} alt="" /><Signature /></div>}
        </div>
        <form method="post" onSubmit={onSubmit}>
          <AdminBrand />
          <h1>登录管理后台</h1>
          <label>账号<input name="username" required autoComplete="username" placeholder="请输入账号"
            autoCapitalize="none" spellCheck={false} /></label>
          <PasswordField name="password" label="密码" />
          {notice && <p role="status" className="ga-notice">{notice}</p>}
          {error && <p role="alert" className="ga-error">{error}</p>}
          <button className="ga-button ga-primary" disabled={!!busy}>{busy || '登录'}</button>
          <a href="/">返回首页</a>
        </form>
      </div>
    </main>
  );
}

export function AccountSettings({ username, dirty, busy, onSubmit }: {
  username: string;
  dirty: boolean;
  busy: string;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  return (
    <form className="ga-account" method="post" onSubmit={onSubmit}>
      <h2><Icon name="密码" />修改密码</h2>
      <label>登录账号<input name="username" autoComplete="username" value={username} readOnly /></label>
      <PasswordField name="currentPassword" label="当前密码" />
      <PasswordField name="newPassword" label="新密码" />
      <PasswordField name="confirmPassword" label="确认新密码" />
      <p>{dirty ? '请先保存或撤销照片更改。' : '修改成功后，所有设备都需要重新登录。'}</p>
      <button className="ga-button ga-primary" disabled={dirty || !!busy}>{busy || '修改密码'}</button>
    </form>
  );
}
