import { NextResponse } from 'next/server';
import crypto from 'node:crypto';
import { load, mutate } from '@/lib/store';
import { hash, check, setSession, clearSession, currentUser } from '@/lib/auth';

// 本接口依赖 node:crypto / scrypt 与 GitHub API，必须运行在 Node.js 运行时。
// 显式声明，避免部署平台把 Route Handler 放进 Edge Runtime（Web API）导致构建/调用失败。
export const runtime = 'nodejs';
// 所有响应都依赖 Cookie 会话与实时数据，禁止构建期静态化，也禁止 CDN 缓存。
export const dynamic = 'force-dynamic';

const NO_STORE = { 'Cache-Control': 'no-store, no-cache, must-revalidate', Vary: 'Cookie' };
const J = (d, s = 200) => NextResponse.json(d, { status: s, headers: NO_STORE });
const bad = (m, s = 400) => J({ error: m }, s);
const httpErr = (m, s) => Object.assign(new Error(m), { status: s }); // 带状态码的业务错误，避免被统一当成 500
const today = () => new Date(Date.now() + (Number(process.env.TZ_OFFSET ?? 8)) * 36e5).toISOString().slice(0, 10);
const pub = ({ pw, ...u }) => u;
const id = () => crypto.randomBytes(6).toString('hex');
const str = (v, n) => String(v ?? '').trim().slice(0, n);

export async function GET(_, { params }) {
  const { action } = await params;

  // 部署自检：访问 /api/health 可确认环境变量是否注入成功（只返回布尔值，不泄露密钥内容）
  if (action === 'health') {
    return J({
      ok: Boolean(process.env.GITHUB_TOKEN && process.env.GITHUB_REPO && process.env.SESSION_SECRET),
      githubToken: Boolean(process.env.GITHUB_TOKEN),
      githubRepo: Boolean(process.env.GITHUB_REPO),
      sessionSecret: Boolean(process.env.SESSION_SECRET),
      node: process.version,
    });
  }

  if (action !== 'state') return bad('未知操作', 404);
  const me = await currentUser();
  if (!me) return J({ user: null });
  const [users, tasks, progress] = await Promise.all([load('users'), load('tasks'), load('progress')]);
  const admin = me.role === 'admin';
  return J({
    user: pub(me), today: today(),
    users: admin ? users.data.map(pub) : [pub(me)],
    tasks: admin ? tasks.data : tasks.data.filter((t) => t.assignee === me.id),
    progress: admin ? progress.data : progress.data.filter((p) => p.userId === me.id),
  });
}

export async function POST(req, { params }) {
  const { action: a } = await params;
  const b = await req.json().catch(() => ({}));
  try {
    if (a === 'register') {
      const name = str(b.name, 20), pw = String(b.password || '');
      if (name.length < 2 || pw.length < 6) return bad('用户名至少 2 个字符，密码至少 6 位');
      const u = await mutate('users', (list) => {
        if (list.some((x) => x.name === name)) return null;
        const nu = { id: id(), name, pw: hash(pw), role: list.length ? 'member' : 'admin', created: today() }; // 第一个注册者为管理员
        list.push(nu); return nu;
      });
      if (!u) return bad('用户名已被使用');
      await setSession(u.id); return J({ ok: true });
    }
    if (a === 'login') {
      const u = (await load('users')).data.find((x) => x.name === str(b.name, 20));
      if (!u || !check(String(b.password || ''), u.pw)) return bad('用户名或密码错误', 401);
      await setSession(u.id); return J({ ok: true });
    }
    if (a === 'logout') { await clearSession(); return J({ ok: true }); }

    const me = await currentUser();
    if (!me) return bad('请先登录', 401);
    const admin = me.role === 'admin';

    if (a === 'task') { // 管理员：添加 / 调整 / 删除任务
      if (!admin) return bad('仅项目管理员可操作', 403);
      if (b.op === 'delete') {
        await mutate('tasks', (list) => { const i = list.findIndex((t) => t.id === b.id); if (i >= 0) list.splice(i, 1); });
        await mutate('progress', (l) => { for (let i = l.length - 1; i >= 0; i--) if (l[i].taskId === b.id) l.splice(i, 1); });
        return J({ ok: true });
      }
      const f = { title: str(b.title, 80), desc: str(b.desc, 500), assignee: str(b.assignee, 20), due: str(b.due, 10) };
      if (!f.title || !f.assignee) return bad('请填写任务标题并选择负责人');
      if (!(await load('users')).data.some((u) => u.id === f.assignee)) return bad('所选负责人不存在，请重新选择');
      await mutate('tasks', (list) => {
        if (b.op === 'add') list.push({ id: id(), ...f, status: '进行中', created: today() });
        else { const t = list.find((x) => x.id === b.id); if (!t) throw httpErr('任务不存在', 404); Object.assign(t, f); }
      });
      return J({ ok: true });
    }
    if (a === 'progress') { // 成员：每天填写自己任务的进展（同一天可修改）
      const t = (await load('tasks')).data.find((x) => x.id === b.taskId);
      if (!t || t.assignee !== me.id) return bad('只能填写分配给自己的任务', 403);
      const pct = Math.max(0, Math.min(100, Math.round(Number(b.percent) || 0))), text = str(b.text, 1000);
      if (!text) return bad('请填写今日进展');
      await mutate('progress', (l) => {
        const e = l.find((p) => p.taskId === t.id && p.userId === me.id && p.date === today());
        if (e) Object.assign(e, { percent: pct, text }); else l.push({ taskId: t.id, userId: me.id, date: today(), percent: pct, text });
      });
      await mutate('tasks', (l) => { const x = l.find((k) => k.id === t.id); if (x) x.status = pct >= 100 ? '已完成' : '进行中'; });
      return J({ ok: true });
    }
    if (a === 'role') { // 管理员：调整成员角色
      if (!admin) return bad('仅项目管理员可操作', 403);
      if (b.userId === me.id) return bad('不能修改自己的角色');
      await mutate('users', (l) => { const u = l.find((x) => x.id === b.userId); if (u) u.role = b.role === 'admin' ? 'admin' : 'member'; });
      return J({ ok: true });
    }
    return bad('未知操作', 404);
  } catch (e) { return bad(e.message, e.status || 500); }
}
