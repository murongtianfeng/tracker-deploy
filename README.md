# 任务进度跟踪

Next.js 15（App Router）全栈应用，**通过 GitHub 仓库推送自动部署到 EdgeOne Pages**（同一份代码仍兼容 Vercel）。
无数据库：用户、任务、进度分别保存在数据仓库的 `data/users.md`、`data/tasks.md`、`data/progress.md`。

## 为什么用 GitHub 仓库存放 .md

Serverless 平台（EdgeOne Pages / Vercel）的运行环境文件系统只读且临时，直接写本地 `.md` 会丢失。
因此应用通过 GitHub Contents API 把数据文件提交到一个**独立的数据仓库**，数据持久、有提交历史、可直接在 GitHub 上阅读。

---

## 一、部署到 EdgeOne Pages

### 1. 准备数据仓库（只需一次）

1. 新建一个**私有** GitHub 仓库（如 `task-data`），用来存放数据文件；建好时至少有一次提交（例如加个 README），确保 `main` 分支存在。
2. 创建 Fine-grained Personal Access Token：仅授权该仓库，权限 `Contents: Read and write`。
3. 记下 `owner/repo` 形式的仓库名，例如 `murongtianfeng/task-data`。

> 数据仓库与代码仓库是两个不同的仓库。Token 只授权数据仓库，不要给代码仓库权限。

### 2. 从 Git 导入项目

控制台入口（任选其一，账号体系相同，按你开通的站点选择）：

- 中国站：https://console.cloud.tencent.com/edgeone/pages
- 国际站 / Makers：https://pages.edgeone.ai/

操作：**创建项目 → 从 Git 导入 → 授权 GitHub → 选择 `tracker-deploy` 仓库 → 下一步**。

### 3. 构建设置

仓库根目录已提供 `edgeone.json`，平台会自动读取（优先级高于控制台设置）：

| 配置项 | 值 | 说明 |
| --- | --- | --- |
| 框架预设 | Next.js（全栈 / SSR） | 不要选成静态站点 |
| installCommand | `npm ci` | 使用仓库里的 `package-lock.json` |
| buildCommand | `npm run build` | 等价 `next build` |
| outputDirectory | `.next` | **必须**；不要填 `out` |
| nodeVersion | `22.11.0` | 平台预装版本之一；本地为 Node 22 |
| 根目录 | `./` | 项目就在仓库根目录 |

> ⚠️ **不要设置 `output: 'export'`**。旧版《框架指南》里"Next.js 必须静态导出"的说明已过时；本项目依赖 `app/api/[action]/route.js` 的 Route Handlers，静态导出会让所有接口消失。当前平台支持 Next.js 13.5+/14/15/16 的 App Router、Route Handlers、SSR、ISR，`next.config.mjs` 中已注明这一点。
>
> 如果控制台把项目识别成了「静态站点」并自动填了输出目录 `out`，请在「项目设置 → 构建部署配置」里手动改回 `.next`。

### 4. 配置环境变量

在「项目设置 → 环境变量」添加（也支持直接粘贴 `.env` 内容批量导入）；**只配置在部署平台，不要提交到仓库**：

| 变量名 | 必填 | 说明 |
| --- | --- | --- |
| `GITHUB_TOKEN` | ✅ | 数据仓库的 Fine-grained Token |
| `GITHUB_REPO` | ✅ | `owner/repo`，如 `murongtianfeng/task-data` |
| `GITHUB_BRANCH` | 可选 | 默认 `main` |
| `SESSION_SECRET` | ✅ | 会话签名密钥，随机长字符串；不配置时生产环境会直接报错 |
| `TZ_OFFSET` | 可选 | 时区偏移（小时），决定"今天"的日期，默认 `8`（北京时间） |

模板见 `.env.example`。修改环境变量后需要**重新部署**才会生效。

### 5. 部署与自检

推送代码即自动触发构建部署。部署完成后：

1. 打开 `https://<项目名>.edgeone.app/api/health`，应返回
   `{"ok":true,"githubToken":true,"githubRepo":true,"sessionSecret":true,...}`。
   只返回布尔值，不会泄露密钥内容。
2. 打开站点，**第一个注册的用户自动成为项目管理员**，管理员可在「成员」页调整其他人角色。
3. 注册后到数据仓库确认 `data/users.md` 已自动创建，说明 GitHub 读写链路正常。

### 6. 域名与备案

- 使用平台分配的 `*.edgeone.app` 子域名：**无需备案**，HTTPS 自动开启。
- 绑定自有域名且加速区域选「中国大陆」：**必须完成 ICP 备案**；加速区域选海外则不受此限，但国内访问会变慢。

---

## 二、故障排查

| 现象 | 原因与处理 |
| --- | --- |
| `/api/health` 里出现 `false` | 环境变量没注入或没重新部署；检查变量名拼写、部署环境（生产/预览）是否选对 |
| 报「未配置 GITHUB_TOKEN / GITHUB_REPO」 | 生产环境禁止写本地文件，按上表补齐变量 |
| 「读取数据失败：401 / 403 / 404」 | Token 过期或权限不足、仓库名不是 `owner/repo`、仓库为私有但 Token 未授权、分支名不对 |
| 「写入数据失败：409 / 422」 | 并发写冲突；代码已内置 4 次自动重试，频繁出现说明多人同时提交，稍后重试 |
| 登录后刷新仍是未登录 | Cookie 的 `Secure` 属性需要 HTTPS；确认用 `https://` 访问，且浏览器未拦截第三方 Cookie |
| 接口返回了别人的数据 | CDN 缓存了 `/api/*`；`edgeone.json` 与 Route Handler 都已设置 `Cache-Control: no-store`，检查控制台是否覆盖了自定义响应头 |
| 构建报 `node:crypto` / Edge Runtime 相关错误 | Route Handler 必须走 Node.js 运行时；`app/api/[action]/route.js` 已声明 `export const runtime = 'nodejs'`，请勿删除 |
| 国内访问偶尔超时 | 函数需要出站访问 `api.github.com`，跨境链路可能慢；可在控制台查看函数日志确认耗时 |
| 构建成功但 `/api/*` 全部 404 | 控制台按旧版「框架指南」把项目判成静态站点了；先在项目设置改回 `.next`。若该站点确实只提供静态导出模式，则必须把 API 迁到平台函数：中国站 `node-functions/api/[action].js`、国际站 `cloud-functions/api/[action].js`，同时把前端改为 `output: 'export'` + 输出目录 `out`（这会让代码失去 Vercel 兼容性，属于另一套方案，不在本仓库默认路径内） |

---

## 三、本地运行

```bash
npm ci
npm run dev
# 未设置 GITHUB_TOKEN 时，数据写入本地 ./data（已 gitignore），不会污染数据仓库
```

`.env.example` 可复制为 `.env.local` 供本地调试。生产环境不会读取本地 `.env` 文件。

## 四、与 Vercel 的关系

代码保持标准 Next.js 15 写法，没有引入任何 EdgeOne 专属 SDK，**同一个仓库仍可在 Vercel 正常部署**：Vercel 会自动忽略 `edgeone.json`，只需在其控制台配置同一组环境变量即可。新增的 `runtime = 'nodejs'`、`dynamic = 'force-dynamic'`、`Cache-Control: no-store` 对两个平台都是有益的标准实践。

## 五、功能

- 注册 / 登录（密码 scrypt 加盐哈希，签名 Cookie 会话）
- 管理员：添加 / 编辑 / 删除任务，按成员查看完成度、今日是否已填、历史记录、逾期提醒
- 成员：每天为自己的任务填写完成度和进展（当天可修改）；完成度 100% 自动标记任务已完成

> 提示：EdgeOne Pages 免费版无 SLA，且限制仅面向个人 / 非商业项目；若用于正式团队生产环境，请评估付费套餐或为数据仓库做好备份。
