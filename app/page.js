'use client';
import { useEffect, useState, useCallback, useRef } from 'react';

const api = async (a, body) => {
  const r = await fetch('/api/' + a, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {});
  const j = await r.json();
  if (!r.ok) throw new Error(j.error || '出错了');
  return j;
};
const hist = (s, taskId) => s.progress.filter((p) => p.taskId === taskId).sort((a, b) => b.date.localeCompare(a.date));

export default function Home() {
  const [s, setS] = useState(null), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const load = useCallback(() => api('state').then(setS).catch((e) => setErr(e.message)), []);
  useEffect(() => { load(); }, [load]);
  const act = async (a, b) => {
    if (lock.current) return false; // 上一个请求还没回来，忽略连点造成的重复提交
    lock.current = true; setBusy(true); setErr('');
    try { await api(a, b); await load(); return true; }
    catch (e) { setErr(e.message); return false; }
    finally { lock.current = false; setBusy(false); }
  };

  if (!s) return <main><p className="sub">{err || '加载中…'}</p></main>;
  if (!s.user) return <Auth act={act} err={err} busy={busy} />;
  const admin = s.user.role === 'admin';
  return (
    <main>
      <header>
        <div><h1>任务进度跟踪</h1><div className="sub">{s.user.name} · {admin ? '项目管理员' : '项目成员'} · 今天 {s.today}</div></div>
        <button className="g" disabled={busy} onClick={() => act('logout', {})}>退出登录</button>
      </header>
      {err && <p className="err" role="alert">{err}</p>}
      {admin ? <Admin s={s} act={act} busy={busy} /> : <Member s={s} act={act} busy={busy} />}
    </main>
  );
}

function Auth({ act, err, busy }) {
  const [reg, setReg] = useState(false), [name, setName] = useState(''), [password, setPw] = useState('');
  return (
    <main className="auth">
      <h1>{reg ? '注册会员' : '登录'}</h1>
      <p className="sub">{reg ? '第一个注册的用户将成为项目管理员。' : '登录后查看你的任务与进度。'}</p>
      {err && <p className="err" role="alert">{err}</p>}
      <div className="box">
        <p><label>用户名<input value={name} onChange={(e) => setName(e.target.value)} autoComplete="username" /></label></p>
        <p><label>密码（至少 6 位）<input type="password" value={password} onChange={(e) => setPw(e.target.value)} autoComplete={reg ? 'new-password' : 'current-password'} onKeyDown={(e) => e.key === 'Enter' && act(reg ? 'register' : 'login', { name, password })} /></label></p>
        <div className="row">
          <button className="b" disabled={busy} onClick={() => act(reg ? 'register' : 'login', { name, password })}>{reg ? '注册并登录' : '登录'}</button>
          <button className="g" onClick={() => setReg(!reg)}>{reg ? '已有账号？去登录' : '没有账号？去注册'}</button>
        </div>
      </div>
    </main>
  );
}

function Member({ s, act, busy }) {
  if (!s.tasks.length) return <div className="box">管理员还没有给你分配任务。分配后会显示在这里。</div>;
  return <>{s.tasks.map((t) => <Report key={t.id} t={t} s={s} act={act} busy={busy} />)}</>;
}

function Report({ t, s, act, busy }) {
  const h = hist(s, t.id), td = h.find((p) => p.date === s.today), last = h[0];
  const [pct, setPct] = useState(td?.percent ?? last?.percent ?? 0), [text, setText] = useState(td?.text ?? '');
  return (
    <div className="box">
      <div className="who"><h2>{t.title}</h2><span className={td ? 'tag' : 'tag w'}>{td ? '今日已填' : '今日未填'}</span></div>
      <div className="sub">{t.desc || '无说明'}{t.due && ` · 截止 ${t.due}`} · 状态：{t.status}</div>
      <div className="row" style={{ marginTop: 10 }}>
        <label className="grow">完成度 {pct}%<input type="range" min="0" max="100" step="5" value={pct} onChange={(e) => setPct(+e.target.value)} /></label>
      </div>
      <p><label>今日进展<textarea value={text} onChange={(e) => setText(e.target.value)} placeholder="今天做了什么？遇到什么问题？" /></label></p>
      <button className="b" disabled={busy} onClick={() => act('progress', { taskId: t.id, percent: pct, text })}>{td ? '更新今日进展' : '提交今日进展'}</button>
      {h.length > 0 && <details><summary>历史记录（{h.length}）</summary><History list={h} /></details>}
    </div>
  );
}

function History({ list }) {
  return <ul className="hist">{list.map((p) => <li key={p.date + p.taskId}><b>{p.date}</b>　{p.percent}%　{p.text}</li>)}</ul>;
}

function Admin({ s, act, busy }) {
  const [tab, setTab] = useState('view');
  const tabs = [['view', '进度总览'], ['tasks', '任务管理'], ['team', '成员']];
  return (
    <>
      <div className="tabs" role="tablist">{tabs.map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>{l}</button>)}</div>
      {tab === 'view' && <Overview s={s} />}
      {tab === 'tasks' && <Tasks s={s} act={act} busy={busy} />}
      {tab === 'team' && <Team s={s} act={act} />}
    </>
  );
}

function Overview({ s }) {
  const people = s.users.filter((u) => s.tasks.some((t) => t.assignee === u.id));
  if (!people.length) return <div className="box">还没有分配任务，请到“任务管理”添加。</div>;
  return people.map((u) => {
    const ts = s.tasks.filter((t) => t.assignee === u.id);
    const missing = ts.filter((t) => t.status !== '已完成' && !hist(s, t.id).some((p) => p.date === s.today)).length;
    return (
      <div className="box" key={u.id}>
        <div className="who"><h2>{u.name}</h2><span className={missing ? 'tag w' : 'tag'}>{missing ? `今日 ${missing} 项未填` : '今日已全部填写'}</span></div>
        {ts.map((t) => {
          const h = hist(s, t.id), pct = h[0]?.percent ?? 0, overdue = t.due && t.due < s.today && t.status !== '已完成';
          return (
            <div className="t" key={t.id}>
              <div className="row"><b className="grow">{t.title}</b><span className="sub">{t.status}{t.due && ` · 截止 ${t.due}`}{overdue && ' · 已逾期'}</span></div>
              <div className="row"><div className="bar" role="progressbar" aria-valuenow={pct}><i style={{ width: pct + '%' }} /></div><span>{pct}%</span></div>
              <div className="sub">{h[0] ? `最近更新 ${h[0].date}：${h[0].text}` : '尚无进展记录'}</div>
              {h.length > 1 && <details><summary>全部记录（{h.length}）</summary><History list={h} /></details>}
            </div>
          );
        })}
      </div>
    );
  });
}

function Tasks({ s, act, busy }) {
  const empty = { title: '', desc: '', assignee: '', due: '' };
  const [f, setF] = useState(empty), [eid, setEid] = useState(null);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const save = async () => { if (await act('task', { op: eid ? 'update' : 'add', id: eid, ...f })) { setF(empty); setEid(null); } };
  const name = (id) => s.users.find((u) => u.id === id)?.name || '（已删除用户）';
  return (
    <>
      <div className="box">
        <h2>{eid ? '调整任务' : '添加任务'}</h2>
        <div className="row">
          <label className="grow">标题<input value={f.title} onChange={set('title')} /></label>
          <label className="grow">负责人<select value={f.assignee} onChange={set('assignee')}><option value="">请选择</option>{s.users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></label>
          <label>截止日期<input type="date" value={f.due} onChange={set('due')} /></label>
        </div>
        <p><label>说明<textarea value={f.desc} onChange={set('desc')} /></label></p>
        <div className="row"><button className="b" disabled={busy} onClick={save}>{eid ? '保存修改' : '添加任务'}</button>{eid && <button className="g" onClick={() => { setEid(null); setF(empty); }}>取消</button>}</div>
      </div>
      <div className="box">
        <h2>全部任务（{s.tasks.length}）</h2>
        {!s.tasks.length && <p className="sub">还没有任务。</p>}
        {s.tasks.map((t) => (
          <div className="t row" key={t.id}>
            <div className="grow"><b>{t.title}</b><div className="sub">{name(t.assignee)}{t.due && ` · 截止 ${t.due}`} · {t.status}</div></div>
            <button className="g" onClick={() => { setEid(t.id); setF({ title: t.title, desc: t.desc, assignee: t.assignee, due: t.due }); window.scrollTo(0, 0); }}>编辑</button>
            <button className="g d" onClick={() => confirm(`删除任务“${t.title}”及其进展记录？`) && act('task', { op: 'delete', id: t.id })}>删除</button>
          </div>
        ))}
      </div>
    </>
  );
}

function Team({ s, act }) {
  return (
    <div className="box">
      <h2>成员（{s.users.length}）</h2>
      {s.users.map((u) => (
        <div className="t row" key={u.id}>
          <b className="grow">{u.name}</b><span className="sub">注册于 {u.created}</span>
          <select style={{ width: 130 }} value={u.role} disabled={u.id === s.user.id} onChange={(e) => act('role', { userId: u.id, role: e.target.value })}>
            <option value="member">项目成员</option><option value="admin">项目管理员</option>
          </select>
        </div>
      ))}
    </div>
  );
}
