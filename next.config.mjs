/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,

  // 重要：本项目使用 app/api/[action]/route.js（Route Handlers）做登录与数据读写，
  // 必须走 EdgeOne Pages 的 Next.js 全栈 / SSR 流水线（构建产物 .next）。
  // 切勿按旧版「框架指南」设置 output: 'export'，静态导出会直接导致 API 路由丢失。
  // 若将来改为纯展示站，才需要 output: 'export' + edgeone.json 里 outputDirectory: 'out'。
};

export default nextConfig;
