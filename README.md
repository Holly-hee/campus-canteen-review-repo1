# 校园食堂菜品评价小程序（1组 · 阶段②设计实现）

> **仓库名称**：仓库1
> **仓库权限**：公开（Public）——任何人可查看、克隆本仓库代码与设计文档；提交需经仓库所有者授权。
> **制品形态**：微信小程序（学生端 / 窗口管理员 / 后台管理员同一小程序，按角色进入）

## 项目简介

解决学生「不知道哪个窗口哪道菜值得吃、踩雷后无处反馈」的问题。基于阶段①的 21 条验收标准与阶段②的设计说明书，完成模块划分、数据模型、核心流程、UML 图以及可运行的小程序前端 + 微信云开发云函数实现。

## 目录结构

```text
仓库1/
├── docs/阶段2设计说明书.md        # 阶段②完整设计说明书（含 Mermaid 模块图/类图/时序图、21条验收映射）
├── database/
│   ├── schema.md                  # 云数据库集合字段、索引与权限规则
│   └── seed-sample.json           # 示例评价数据（与好评榜/差评筛选口径一致）
├── miniprogram/                   # 微信小程序前端
│   ├── app.js / app.json / app.wxss
│   ├── utils/                     # cloud、auth、draft、format（Platform 支撑）
│   ├── components/                # review-card、empty-state
│   ├── pages/                     # index、windows、dish、publish、search、my-reviews、hot-list、login
│   └── packageAdmin/              # 管理端分包：merchant（窗口工作台）、admin（审核台）
├── cloudfunctions/                # 微信云开发云函数（云函数 V2 / Node.js 24，@cloudbase/node-sdk 4.x）
│   ├── _shared/index.js           # 公共库：V2 SDK 适配层、鉴权、校验、匿名过滤、统计重算、审核留痕
│   ├── login / catalog / review / interaction / search
│   ├── rank / moderation / merchant / initData
│   └── */common/index.js          # 由 scripts/build-cloudfunctions.js 同步生成
├── scripts/
│   ├── build-cloudfunctions.js    # 同步 _shared 到各云函数并生成 package.json
│   ├── set-repo-public.ps1        # 将远端仓库权限设置为「公开」的辅助脚本
│   └── push-to-github-api.js      # 通过 GitHub API 创建公开仓库并推送（绕开 github.com 不可达）
├── tests/
│   ├── mock-wx-server-sdk.js      # 内存版云开发模拟环境
│   └── run.js                     # 核心验收标准回归测试（40 条断言）
├── project.config.json
├── sitemap.json
└── LICENSE                        # MIT License
```

## 快速开始（让首页出现真实数据）

1. 用微信开发者工具打开本目录（已内置 AppID；如需换用自己的小程序，修改 `project.config.json` 的 `appid`）。
2. 点工具栏「**云开发**」→ 开通并创建一个云环境（如 `cloud1`）。此时若首页显示「0 个窗口 / 暂无已上架窗口」、控制台报云函数未找到，属正常现象，完成后续步骤即可。
3. 右键 `cloudfunctions` 下**每个云函数目录** →「上传并部署：云端安装依赖」（`_shared` 不是云函数，无需部署；`common` 已随代码同步）。需部署：`bootstrap`、`login`、`catalog`、`review`、`interaction`、`search`、`rank`、`moderation`、`merchant`、`initData`。
4. **一键初始化**：右键 `cloudfunctions/bootstrap` →「上传并部署」，再在云函数列表点「测试」执行。它会**自动创建全部 10 个集合**，写入 3 个食堂、6 个窗口、9 道菜品、搜索索引与 16 条示例评价，并把当前微信用户提升为 `sys_admin`。
5. 在云开发控制台 →「数据库」，把 10 个集合权限设为「仅管理端可读写」，并按 `database/schema.md` 建索引（其中 `user.openid`、`like_record (review_id, user_id)` 为唯一索引）。
6. 回到模拟器点「编译」，首页即可看到食堂与窗口，好评榜、搜索、详情、审核台、工作台均可完整体验。

## 本地回归测试

无需微信开发者工具，可直接用内存模拟云环境验证核心验收逻辑（提交校验、指纹去重、幂等、审核与统计、点赞、软删除、好评榜、窗口工作台、匿名与审计）：

```bash
node tests/run.js
```

## 核心设计要点

- **数据所有权分模块**：评价状态仅 `Moderation` 修改，`Review` 只写 `pending`；菜品名称仅 `Catalog` 写库并生成 `search_index`，`Search` 只读快照。
- **可见与计入解耦**：作者本人 3 秒内可见待审核评价并置顶（第1条）；平均分与好评榜只统计「审核通过且未删除」的有效评价（第4、7条）。
- **软删除 + 统一口径**：`review.deleted_at` 软删除，所有列表与统计按 `deleted_at == null` 过滤，保留审核留痕（第6、11条）。
- **三层防重**：客户端幂等键、服务端 24h 内容指纹（`score + normalize(content)`，排除被驳回记录）、点赞唯一索引（第5、16条）。
- **断网草稿**：评分、文字与图片临时路径写入客户端 Storage（`draft:{dish_id}`，24h），恢复网络后不自动提交（第18条）。
- **匿名隐私**：`review` 集合不存昵称头像，仅存 `user_id`；输出统一匿名过滤，反查身份需 `sys_admin` 并写 `audit_log`（第20条）。
- **性能**：`dish` 冗余 `avg_score` / `review_count`，首屏只读预计算字段，事件重算 + 定时对账（第19条）。

## 仓库权限（公开）

本仓库按课程要求设置为**公开（Public）**，已发布到 GitHub：`https://github.com/Holly-hee/campus-canteen-review-repo1`（本地目录名为「仓库1」；GitHub 仓库名不支持中文，故采用英文名）。

若推送到其他平台后需要确认或切换为公开，可使用：

```powershell
$env:REPO_TOKEN = "<你的 Personal Access Token>"
powershell -ExecutionPolicy Bypass -File scripts/set-repo-public.ps1 -Platform gitee
# 或 -Platform github
```

脚本会调用平台 API 将目标仓库的 `private` 置为 `false`（公开），并校验返回结果。若尚无远端仓库，先在 Gitee / GitHub 新建公开仓库，然后：

```bash
git remote add origin <你的仓库URL>
git push -u origin main
```

## 提交记录与 AI 参与说明

| 提交 | 说明 | AI 参与 |
| --- | --- | --- |
| `b850657` | 阶段2设计与实现（仓库1，公开）：模块划分、数据模型、前端页面与 10 个云函数 | 否 |
| `4995527` | 补齐分包、筛选、权限与幂等修复并增加本地验收回归测试（44 条断言） | 否 |
| `e38fd59` | 增加 bootstrap 一键初始化云函数并更新快速开始指引 | 否 |
| `e7852a9` / `e72dc5c` | 增加通用 GitHub API 同步脚本、处理中文路径 | 否 |
| `e003f7f` | 明确逐集合数据库权限表 | 否 |
| `36c7df2` | 接入 CloudBase 环境并配置云函数部署与一键初始化 | 否 |
| `33337fd` | **适配云函数 V2 运行时**：公共库迁移至 `@cloudbase/node-sdk` 4.x + `CLOUDBASE_APIKEY` 注入，根治 `missing secretId` | **是（AI 参与）** |
| 测试桥接提交 | `tests/run.js` 补充 `@cloudbase/node-sdk` 兼容桥接，使 44 条本地回归断言在 V2 迁移后继续通过 | **是（AI 参与）** |

> 说明：本环境使用云函数 V2（PG 模式），运行时不再自动下发 `TENCENTCLOUD_SECRETID`。`33337fd` 由 AI 辅助定位该根因并实现 SDK 适配层，业务代码零改动；管理员 API Key 仅通过云端函数环境变量 `CLOUDBASE_APIKEY` 注入，不写入仓库。

## 已知限制 / 暂未实现

- **云函数 V2 凭证依赖**：换用其他云环境或重新部署导致环境变量丢失时，需重新为 10 个函数注入 `CLOUDBASE_APIKEY`（管理员凭证，勿入库）；V1 环境可将 `cloudfunctions/*/common/index.js` 与 `_shared/index.js` 恢复为 `wx-server-sdk`。
- **云存储未开通**：`review` 的 `uploadFile`（图片 base64 上传）在 `STORAGE_BUCKET_NOT_FOUND` 时会失败；当前示例评价以 `image_file_ids` 占位，需在云开发控制台开通云存储后图片上传才可用。
- **定时对账未自动触发**：云函数 V2 暂不支持定时触发器，`rank` 的 `reconcile`（统计对账）需手动调用，未配置定时自动执行。
- **搜索为精确/前缀快照匹配**：基于 `search_index` 集合，菜品改名时由 `Catalog` 同步重建；未实现分词、模糊容错与拼音搜索。
- **图片内容安全审核**：`moderation` 仅覆盖文字评论，未接入 `security.imgSecCheck` 等图片鉴黄接口。
- **真实支付/订单、推送订阅消息、多端账号体系**：均不在本项目范围内，未实现。
