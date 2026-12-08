import fs from 'fs/promises';

const T = process.env.GITHUB_TOKEN, R = process.env.GITHUB_REPO, B = process.env.GITHUB_BRANCH || 'main';
const url = (n) => `https://api.github.com/repos/${R}/contents/data/${n}.md`;
const H = { Authorization: `Bearer ${T}`, Accept: 'application/vnd.github+json', 'Content-Type': 'application/json' };
const parse = (t) => { const m = t.match(/```json\n([\s\S]*?)\n```/); return m ? JSON.parse(m[1]) : []; };
const render = (n, d) => `# ${n}\n\n> 本文件由系统自动维护，请勿破坏下方 JSON 结构。\n\n\`\`\`json\n${JSON.stringify(d, null, 2)}\n\`\`\`\n`;

// 读取 data/<name>.md；未配置 GITHUB_TOKEN 时读写本地 ./data（仅用于本地开发）
export async function load(n) {
  if (!T) {
    try { return { data: parse(await fs.readFile(`data/${n}.md`, 'utf8')) }; } catch { return { data: [] }; }
  }
  const r = await fetch(`${url(n)}?ref=${B}`, { headers: H, cache: 'no-store' });
  if (r.status === 404) return { data: [] };
  if (!r.ok) throw new Error('读取数据失败：' + r.status);
  const j = await r.json();
  return { data: parse(Buffer.from(j.content, 'base64').toString()), sha: j.sha };
}

// 读 → 修改 → 写回；遇到并发冲突自动重试
export async function mutate(n, fn) {
  for (let i = 0; i < 4; i++) {
    const { data, sha } = await load(n);
    const out = await fn(data);
    if (!T) {
      await fs.mkdir('data', { recursive: true });
      await fs.writeFile(`data/${n}.md`, render(n, data));
      return out;
    }
    const r = await fetch(url(n), {
      method: 'PUT', headers: H,
      body: JSON.stringify({ message: `update ${n}`, content: Buffer.from(render(n, data)).toString('base64'), sha, branch: B }),
    });
    if (r.ok) return out;
    if (r.status !== 409 && r.status !== 422) throw new Error('写入数据失败：' + r.status);
  }
  throw new Error('保存冲突，请重试');
}
