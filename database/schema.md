# 云数据库集合设计与索引

> 微信云开发 · Node.js 16 云函数。所有集合在云开发控制台创建，索引按本表配置。
> 统一口径：有效评价 = `status == 'approved'` 且 `deleted_at == null`；统计只由 `rank.rebuildDishStat` 计算。

## 集合清单

| 集合 | 字段 | 说明 |
|---|---|---|
| `user` | `user_id`, `openid`, `role`(`student`/`window_admin`/`sys_admin`), `window_id`, `nickname`, `avatar`, `created_at` | 角色与所属窗口 |
| `canteen` | `canteen_id`, `name`, `sort_no` | 食堂排序 |
| `window` | `window_id`, `canteen_id`, `name`, `sort_no`, `status`(`on`/`off`), `admin_user_id` | 窗口上架与管理员 |
| `dish` | `dish_id`, `window_id`, `name`, `price`(String 两位小数), `image_file_ids`, `status`, `avg_score`(null 表示暂无评分), `review_count`, `created_at` | `avg_score`/`review_count` 为冗余聚合字段 |
| `review` | `review_id`, `dish_id`, `user_id`, `score`(1–5), `content`(≤300 字符), `image_file_ids`, `is_anonymous`, `status`(`pending`/`approved`/`rejected`), `reject_reason`, `fingerprint`, `idempotency_key`, `like_count`, `created_at`, `deleted_at` | **不存昵称与头像 URL**，仅存 `user_id`；软删除 |
| `review_image` | `review_id`, `file_id`, `format`(`jpg`/`png`), `size_kb`(≤5120), `sort_no` | 图片元信息 |
| `like_record` | `like_id`, `review_id`, `user_id`, `created_at` | 点赞唯一记录 |
| `reply` | `reply_id`, `review_id`, `window_id`, `admin_user_id`, `content`, `created_at`, `updated_at`, `deleted_at` | 窗口回复，软删除 |
| `audit_log` | `log_id`, `review_id`, `admin_id`, `result`(`approved`/`rejected`/`reveal_identity`), `reason`, `created_at` | 审核与反查留痕 |
| `search_index` | `doc_id`(`dish_*`/`window_*`), `type`, `ref_id`, `name`, `window_id`, `canteen_id`, `status`, `updated_at` | 仅由 Catalog 写入的索引快照 |

## 索引配置

| 集合 | 索引字段 | 类型 | 用途 |
|---|---|---|---|
| `user` | `openid` | 唯一 | 登录换 openid |
| `window` | `canteen_id` ASC, `sort_no` ASC | 普通 | 第2条窗口排序 |
| `dish` | `window_id` ASC, `status` ASC | 普通 | 窗口菜品列表 |
| `review` | `dish_id` ASC, `created_at` DESC | 普通 | 详情页倒序 |
| `review` | `user_id` ASC, `created_at` DESC | 普通 | 我的评价 |
| `review` | `user_id` ASC, `dish_id` ASC, `fingerprint` ASC, `created_at` ASC | 普通 | 第16条 24h 内容指纹去重 |
| `like_record` | `review_id` ASC, `user_id` ASC | **唯一** | 第5条点赞唯一约束 |
| `reply` | `review_id` ASC, `created_at` ASC | 普通 | 评价下方回复 |
| `audit_log` | `review_id` ASC, `created_at` DESC | 普通 | 审核留痕查询 |
| `search_index` | `name` ASC | 普通 | 搜索（配合正则匹配） |

## 权限与隐私规则

- 所有读写都经云函数（`cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })`），云数据库权限设为「仅管理端可读写」，禁止客户端直连集合。
- 匿名评价输出统一经 `sanitizeReview`：`is_anonymous = true` 时仅返回「匿名用户」，不返回 `nickname`/`avatar` 字段。
- 反查匿名身份仅 `sys_admin` 可调用 `moderation.revealIdentity`，并写入 `audit_log`。
- 删除评价仅软删除 `deleted_at`，保留 `audit_log`；所有统计与列表查询必须带 `deleted_at == null`。
