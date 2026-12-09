# Darling Blog

「妲零」的个人博客 —— 一个用 Astro 7 手写前端的静态站，写技术、写工程习惯、也写点不那么技术的观察。

- **线上站点**：https://i02sdarling.github.io
- **GitHub 仓库**：https://github.com/i02sDarling/i02sDarling.github.io
- **所属工作区**：`D:\Darling`（同级还有 `darling-studio/`「妲零」本地工具集与 `userscripts/` 油猴脚本，三个独立 Git 仓库）

## 这个仓库是什么

不是脚手架示例，也不是通用博客模板。整站围绕一个人长期写作的排版需求改造过：

| 能力 | 实现 |
|---|---|
| 正文排印 | 中文引号成对修正、加粗提色、锚点、外链图标、图片组、文末终端导航（自定义 remark/rehype 插件，见 `src/plugins/` 与 `src/shared/plugins/`） |
| 数学公式 | `remark-math` + `rehype-katex`，并带金额护栏（`$0.54` 不会被当成公式） |
| 代码块 | Shiki `github-dark` + 行内/块级复制 |
| 阅读体验 | 按字数长文分段、换页进度条、阅读量统计（GoatCounter，可选） |
| 附加页面 | `/resume` 简历（可导出 PDF）、`/skills` 技能、`/scripts` 脚本库 |
| 订阅与 SEO | `/rss.xml`、`/sitemap.xml`、`/robots.txt`，构建期抓取外链图标 |

## 目录结构

```text
darling-blog/
├── src/
│   ├── content/posts/      # 文章正文（Markdown，带 `> metadata:` 头）
│   ├── pages/              # 路由：首页、简历、技能、脚本、rss/sitemap/robots
│   ├── layouts/ components/ styles/   # 版式、组件与设计变量
│   ├── plugins/            # 本仓专用 remark / rehype 插件
│   └── shared/plugins/     # 与 darling-studio 共用的解析插件
├── public/                 # 静态资源
├── docs/                   # 本仓设计说明
├── .github/workflows/deploy.yml   # 推 main 即发布到 GitHub Pages
└── AGENTS.md               # 开发约定（改代码前先读）
```

## 本地开发

要求 Node ≥ 22.12。

```sh
npm install
npm run dev        # 前台开发服务器（会先清掉残留实例）
npm run build      # 产出 dist/
npm run preview    # 预览构建结果
```

agent 需要跨多次工具调用保持服务时用后台模式：`npm run dev:bg` / `npm run dev:stop` / `npm run dev:status`。**后台实例不会随终端退出，用完必须 stop**，否则 4321 被占会再起一台 4322。

## 发布

`push main` 即触发 GitHub Actions 构建并部署到 GitHub Pages（`.github/workflows/deploy.yml`）。站点域名由 `astro.config.mjs` 的 `site` 字段决定。

## 写作与改动约定

- **文章正文的唯一真源是 `C:\Users\Administrator\Documents\妲零-博客源笔记-改后同步`**。不要在 `src/content/posts/` 里直接改正文，两边会分叉；改源笔记后用 project 的发布流程同步过来。
- 文章排印规则（加粗提色、引用、锚点、外链图标等）以 `../darling-studio/AGENTS.md` 的「文章正文排印」章节为准。
- 本仓开发约定、并行 worktree 流程见 `AGENTS.md`。
