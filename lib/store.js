// 数据仓库：GitHub Contents API。
// 生产环境（EdgeOne Pages / Vercel）的文件系统是只读且临时的，直接写本地 .md 会丢失，
// 因此统一把 data/*.md 提交到一个独立的 GitHub 仓库，数据持久、有历史、可直接在 GitHub 阅读。
// 本地开发若未配置 GITHUB_TOKEN，则退回读写 ./data（已在 .gitignore 中排除）。

// 按需读取环境变量：Serverless 冷启动时环境变量的注入时机由平台决定，
// 不要在模块顶层把值缓存进常量，否则可能读不到控制台里配置的变量。
const cfg = () => ({
  token: process.env.GITHUB_TOKEN || '',
  repo: (process.env.GITHUB_REPO || '').replace(/^\/+|\/+$/g, ''),
  branch: process.env.GITHUB_BRANCH || 'main',
});
const url = (c, n) => `https://api.github.com/repos/${c.repo}/contents/data/${n}.md`;
const headers = (c) => ({
  Authorization: `Bearer ${c.token}`,
  Accept: 'application/vnd.github+json',
  'Content-Type': 'application/json',
  'X-GitHub-Api-Version': '2022-11-28',
  'User-Agent': 'task-tracker-pages',
});
const parse = (t) => { const m = t.match(/```json\n([\s\S]*?)\n```/); return m ? JSON.parse(m[1]) : []; };
const render = (n, d) => `# ${n}\n\n> 本文件由系统自动维护，请勿破坏下方 JSON 结构。\n\n\`\`\`json\n${JSON.stringify(d, null, 2)}\n\`\`\`\n`;

// 用 Web 标准 API 做 UTF-8 ⇄ Base64，避免依赖 Buffer，Node 与 Edge 运行时都可用
const toBase64 = (text) => {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
};
const fromBase64 = (b64) => new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\s/g, '')), (ch) => ch.charCodeAt(0)));

const isProd = () => process.env.NODE_ENV === 'production';
const assertConfig = (c) => {
  if (!c.token || !c.repo) {
    throw new Error('未配置 GITHUB_TOKEN / GITHUB_REPO：请在部署平台的「环境变量」中添加；访问 /api/health 可查看配置状态');
  }
};

// 读取 data/<name>.md；未配置 GITHUB_TOKEN 时读写本地 ./data（仅用于本地开发）
export async function load(n) {
  const c = cfg();
  if (!c.token) {
    if (isProd()) assertConfig(c);
    const fs = await import('node:fs/promises'); // 动态引入，避免在无磁盘的 Serverless 产物里静态打包 fs
    try { return { data: parse(await fs.readFile(`data/${n}.md`, 'utf8')) }; } catch { return { data: [] }; }
  }
  const r = await fetch(`${url(c, n)}?ref=${encodeURIComponent(c.branch)}`, { headers: headers(c), cache: 'no-store' });
  if (r.status === 404) return { data: [] }; // 数据仓库里还没有这个文件，按空数据处理
  if (!r.ok) throw new Error('读取数据失败：' + r.status + '（请检查 GITHUB_TOKEN 权限与 GITHUB_REPO 是否为 owner/repo）');
  const j = await r.json();
  return { data: parse(fromBase64(j.content)), sha: j.sha };
}

// 读 → 修改 → 写回；遇到并发冲突（409/422）自动重试
export async function mutate(n, fn) {
  const c = cfg();
  const local = !c.token;
  if (local && isProd()) assertConfig(c);
  for (let i = 0; i < 4; i++) {
    const { data, sha } = await load(n);
    const out = await fn(data);
    if (out === null) return null; // 业务层判定「不修改」（如用户名重复），不要产生无意义的提交
    if (local) {
      const fs = await import('node:fs/promises');
      await fs.mkdir('data', { recursive: true });
      await fs.writeFile(`data/${n}.md`, render(n, data), 'utf8');
      return out;
    }
    const r = await fetch(url(c, n), {
      method: 'PUT', headers: headers(c),
      body: JSON.stringify({ message: `update ${n}`, content: toBase64(render(n, data)), sha, branch: c.branch }),
    });
    if (r.ok) return out;
    if (r.status !== 409 && r.status !== 422) {
      throw new Error('写入数据失败：' + r.status + '（请检查 Token 是否具备 Contents 读写权限、分支名是否正确）');
    }
  }
  throw new Error('保存冲突，请重试');
}
