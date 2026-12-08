import crypto from 'node:crypto';
import { cookies } from 'next/headers';
import { load } from './store';

// 生产环境必须配置 SESSION_SECRET：缺失时宁可报错，也不能用公开的默认密钥签发会话
const S = () => {
  if (process.env.SESSION_SECRET) return process.env.SESSION_SECRET;
  if (process.env.NODE_ENV === 'production') {
    throw new Error('SESSION_SECRET 未设置：请先在部署平台（EdgeOne Pages / Vercel）的「环境变量」中配置一个随机长字符串');
  }
  return 'dev-secret';
};
const sign = (v) => crypto.createHmac('sha256', S()).update(v).digest('hex');

export const hash = (p, s = crypto.randomBytes(16).toString('hex')) => s + ':' + crypto.scryptSync(p, s, 32).toString('hex');
export const check = (p, h) => {
  const a = Buffer.from(hash(p, h.split(':')[0])), b = Buffer.from(h);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
};
export async function setSession(id) {
  (await cookies()).set('s', `${id}.${sign(id)}`, { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/', maxAge: 60 * 60 * 24 * 30 });
}
export async function clearSession() { (await cookies()).delete('s'); }
export async function currentUser() {
  const v = (await cookies()).get('s')?.value;
  if (!v) return null;
  const [id, sig] = v.split('.');
  if (!sig) return null;
  const x = Buffer.from(sig), y = Buffer.from(sign(id));
  if (x.length !== y.length || !crypto.timingSafeEqual(x, y)) return null;
  return (await load('users')).data.find((u) => u.id === id) || null;
}
