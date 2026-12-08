# 任务进度跟踪

Next.js（App Router）+ Vercel。**无数据库**：用户、任务、进度分别保存在 `data/users.md`、`data/tasks.md`、`data/progress.md`。

## 为什么用 GitHub 仓库存放 .md
Vercel 的运行环境文件系统是只读且临时的，直接写本地 .md 会丢失。因此应用通过 GitHub API
把 .md 文件提交到一个**数据仓库**中，数据持久、可查看历史、可直接在 GitHub 上阅读。

## 部署步骤
1. 新建一个**私有** GitHub 仓库（如 `task-data`），用来存放数据文件。
2. 创建 Fine-grained Token：仅授权该仓库，权限 `Contents: Read and write`。
3. 把本项目推送到另一个 GitHub 仓库，在 Vercel 中 Import。
4. 在 Vercel → Settings → Environment Variables 添加：
   `GITHUB_TOKEN`、`GITHUB_REPO`、`GITHUB_BRANCH`（可选）、`SESSION_SECRET`、`TZ_OFFSET`（可选）。
5. 部署后打开网站，**第一个注册的用户自动成为项目管理员**，管理员可在“成员”页调整其他人角色。

## 本地运行
```
npm install
npm run dev   # 未设置 GITHUB_TOKEN 时，数据写入本地 ./data
```

## 功能
- 注册 / 登录（密码 scrypt 加盐哈希，签名 Cookie 会话）
- 管理员：添加 / 编辑 / 删除任务，按成员查看完成度、今日是否已填、历史记录、逾期提醒
- 成员：每天为自己的任务填写完成度和进展（当天可修改）；完成度 100% 自动标记任务已完成
