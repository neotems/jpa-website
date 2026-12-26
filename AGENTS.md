# AGENTS.md

本文件面向参与本仓库维护的 AI 编程助手与开发者，说明 Spring Boot JPA Plus 官网的定位、约束、开发规范与内容边界。修改本仓库前请先阅读本文。

## 项目定位

| 项 | 值 |
| --- | --- |
| 官网 | https://jpa.helpenx.com |
| 官网仓库 | https://github.com/neotems/jpa-website （`main` 分支） |
| 产品源码 | https://github.com/neopen/spring-boot-jpa-plus |
| 讨论 / 问题 | https://github.com/neopen/spring-boot-jpa-plus/discussions · https://github.com/neopen/spring-boot-jpa-plus/issues |
| 技术博客 | https://pengline.cn |
| 联系邮箱 | neopen.dev@gmail.com |
| 产品定位 | Spring Boot 的 JPA 增强工具包：动态查询、HQL/SQL 构建器、实体转换、批量操作与分页 |
| 当前版本 | **0.9.0**（文档按 0.9 编写，与 Maven 制品一致；JDK 17+、Spring Boot 3.x、Hibernate 6.x） |
| 技术栈 | VitePress 1.6（Vue 3 主题），Node.js，Maven 制品坐标为 `io.github.neopen:*` |

## 常用命令

```bash
npm install
npm run dev       # 本地开发预览
npm run build     # 构建站点，产物在 .vitepress/dist/
npm run preview   # 预览构建产物
```

注意：本仓库是 VitePress，构建脚本是 `npm run build`（没有 `docs:build`）。改动文档或主题后必须执行 `npm run build` 验证。

## 目录结构

| 路径 | 说明 |
| --- | --- |
| 根目录中文文档 | `guide/`（开始与迁移）、`core/`（核心能力）、`query/`（查询手册）、`convert/`（转换）、`extension/`（扩展，需单独引入）、`reference/`（配置与 API 索引），以及 `index.md`、`examples.md`、`faq.md`、`version.md` |
| `en/` | 英文文档，与中文目录结构逐页对应（`en/core/...`、`en/guide/...` 等） |
| `.vitepress/config.mts` | 站点配置：中英文两套 `nav` / `sidebar`、footer、搜索、`srcExclude` |
| `.vitepress/theme/index.ts` | 自定义主题：文档页顶部模块徽标（根据所在目录显示 Maven 模块与是否包含在 starter 中）与文末 Issues 反馈入口 |
| `.vitepress/theme/custom.css` | 自定义样式 |
| `.vitepress/dist/` | 构建产物（已忽略，不要手改） |
| `public/CNAME` | 自定义域名 `jpa.helpenx.com` |
| `.github/workflows/deploy.yml` | GitHub Actions 部署：构建站点后检出产品源码仓库生成 Javadoc 并挂载到 `/api` |

## 文档与内容规则

1. **单一版本文档**：本站当前不启用 VitePress 多版本文档（没有 `versioned_docs`），文档与当前发布版本（0.9.0）保持一致；版本历史与兼容性基线集中在 `version.md` / `en/version.md`，发版时同步更新版本总览表与迁移指南（如 `guide/migration-0.8-to-0.9.md`）。
2. **中英文同步**：中文为准，`en/` 下同名页面同步更新；目录结构、页面文件名与侧边栏条目需一一对应。
3. **导航与侧边栏**：`.vitepress/config.mts` 中 `locales.root.themeConfig`（中文）与 `locales.en.themeConfig`（英文）各自维护 nav / sidebar，新增或调整页面时必须同时更新两套配置，否则会出现导航缺失或 404。
4. **模块归属准确**：`core` 与 `query` 属于 `spring-boot-jpa-plus-core`（已包含在 starter 中）；`convert` 属于 `spring-boot-jpa-plus-convert`（已包含在 starter 中，也可单独引入）；`extension` 属于 `spring-boot-jpa-plus-extension`（**不在 starter 内，需单独引入**）。文档描述依赖与坐标时以此为准，不夸大、不遗漏。
5. **功能描述真实**：只描述产品实际能力与边界；版本里程碑中标注的 API 重命名 / 移除、0.5.0 及更早版本不包含的能力（多租户、数据权限、变更历史、动态数据源等）不要写成所有版本都支持。
6. **官网文档风格**：清晰易懂、少废话、有依据；每个知识点尽量包含「使用场景」「注意事项与建议」；配置项、字段、API 优先表格化；说明页精简，参考页完整。
7. **根目录 Markdown 限制**：VitePress 会把根目录所有 `.md` 当作页面扫描，`README.md`、`LICENSE`、`AGENTS.md` 通过 `srcExclude` 排除，不要把它们当作站点页面；新增根目录非站点文件时记得加入 `srcExclude`。
8. **链接与路径**：站内链接使用无后缀路径（如 `/guide/getting-started`、`/en/core/dao`），`cleanUrls: false`，不要手写 `.html` 或写错英文前缀。

## 通用开发约束

- 所有官网联系邮箱统一使用 `neopen.dev@gmail.com`（中英文页脚均已渲染 `mailto:` 链接）；脱敏示例邮箱（如 `alice@example.com`）无需替换。
- 手工引用 CSS / JS 静态资源时必须追加版本号（如 `?v=1`），避免浏览器缓存导致更新不生效；VitePress 构建产物自带哈希的资源除外。
- 通用能力优先沉淀常量与统一配置，按标准架构与合适的设计模式实现。
- 表格样式不要强制 `display: table; width: 100%`，否则会覆盖默认横向滚动，导致超宽表格溢出页面。
- 前端交互提示不要使用原生 `alert` / `confirm`，沿用站点现有组件与样式。
- 页脚：保持「Discussions / Issues / 联系邮箱」与「NeoPen 作者 + Apache-2.0」版权声明（中文与英文两套 footer 都要同步）；页脚外链统一 `target="_blank" rel="noopener"`。
- 提交按功能分次进行，并按 `docs` / `chore` / `feat` / `fix` 等类型分别提交；完成开发后先提交 Git，再触发部署。
- 推送到 `main` 会触发 `.github/workflows/deploy.yml` 通过 GitHub Pages 自动部署（构建阶段会检出 `neopen/spring-boot-jpa-plus` 的 `main` 分支、使用 JDK 17 执行 `mvn -B -q javadoc:aggregate` 并把 Javadoc 复制到 `.vitepress/dist/api`；Javadoc 生成失败不阻断站点发布）；未确认前不要推送。

## 内容特别说明

- 文档分区：`guide`（快速开始、模块与依赖、FAQ、迁移指南、版本发布）、`core`（DAO、动态条件查询、Specification 构建器/执行器、注解式条件、安全排序、游标分页、逻辑删除、审计字段、变更历史、多租户、行级数据权限、过滤跳过、跨线程上下文传播、批量操作、动态数据源、指标监控、性能基线、PostgreSQL JSONB、DTO 投影、枚举值转换、字段加密、树形结构、雪花 ID）、`query`（查询手册、HQL、原生 SQL）、`convert`（Entity → VO、参数映射、日期校验）、`extension`（幂等控制、接口限流、操作日志、数据脱敏、乐观锁重试、慢方法日志、统一分页响应）、`reference`（配置项、API 索引）。
- `.vitepress/theme/index.ts` 的 `MODULE_INFO` / `DIR_TO_MODULE` 决定每个页面顶部的模块徽标（artifact、说明、是否属于 extension），新增目录或调整模块归属时需同步更新该映射与中英文说明。
- 站点内容许可为 CC BY 4.0，产品本体为 Apache-2.0；`README.md` 与 `LICENSE` 已在 `srcExclude` 中排除，不参与构建。
- 部署工作流中的 Javadoc 输出路径为 `/api`，与站点文档外的 API 文档入口对应；不要删除 `.github/workflows/deploy.yml` 中的 Javadoc 步骤。
