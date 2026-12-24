const Module = require('module');
const mock = require('./mock-wx-server-sdk');
const path = require('path');

const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'wx-server-sdk') return mock.cloud;
  if (request === '@cloudbase/node-sdk') {
    return { SYMBOL_CURRENT_ENV: 'mock-env', init: () => mock.cloud };
  }
  return originalLoad.apply(this, arguments);
};

const setOpenid = (openid) => {
  process.env.WX_OPENID = openid;
  mock.setOpenid(openid);
};

const call = (name, data) => mock.cloud.callFunction({ name, data }).then((r) => r.result);
let passed = 0;
function assert(cond, msg) {
  if (!cond) throw new Error('断言失败：' + msg);
  passed++;
}

async function main() {
  mock.reset();
  const { store } = mock;

  // 学生登录（第12条相关）
  setOpenid('oid_s1');
  const s1 = (await call('login', {})).data;
  assert(s1.role === 'student', '新用户默认学生角色');
  setOpenid('oid_admin');
  const admin = (await call('login', {})).data;
  store.get('user').find((u) => u.user_id === admin.user_id).role = 'sys_admin';
  const sysAdmin = (await call('login', {})).data;
  assert(sysAdmin.role === 'sys_admin', '后台管理员角色生效');

  // 初始化目录与搜索索引（第2、8条）
  const init = await call('initData', {});
  assert(init.code === 0 && init.data.dishes === 9, 'initData 初始化目录成功');
  const windows = (await call('catalog', { action: 'getWindows', canteen_id: 'c1' })).data.list;
  assert(windows.map((w) => w.sort_no).join(',') === '1,2,3', '窗口按 sort_no 升序（第2条）');

  // 搜索（第3、8条）
  assert((await call('search', { action: 'query', keyword: '麻婆' })).data.list[0].id === 'd1', '菜品名搜索命中');
  assert((await call('search', { action: 'query', keyword: '川味' })).data.list[0].type === 'window', '窗口名搜索命中');
  assert((await call('search', { action: 'query', keyword: '不存在的菜' })).data.empty === true, '无匹配返回空态');

  // 提交前校验（第13–15条）
  setOpenid('oid_s1');
  let r = await call('review', { action: 'submit', dish_id: 'd3', score: 5, content: '   ' });
  assert(r.code === 400 && r.field === 'content', '空文字拒绝提交（第13条）');
  r = await call('review', { action: 'submit', dish_id: 'd3', score: 5, content: '好'.repeat(301) });
  assert(r.code === 400 && r.limit === 300, '超300字拒绝提交（第14条）');
  r = await call('review', { action: 'submit', dish_id: 'd3', score: 5, content: '不错',
    images: [{ format: 'gif', size: 100 }] });
  assert(r.code === 400 && r.field === 'images', '非法图片格式拒绝（第15条）');
  r = await call('review', { action: 'submit', dish_id: 'd3', score: 5, content: '不错',
    images: [{ format: 'jpg', size: 6 * 1024 * 1024 }] });
  assert(r.code === 400 && r.field === 'images', '超5MB图片拒绝（第15条）');

  // 提交与作者可见（第1、16、20条）
  r = await call('review', { action: 'submit', dish_id: 'd3', score: 5, content: '   really    tasty  ', is_anonymous: true });
  assert(r.code === 0 && r.data.status === 'pending', '提交写入 pending（第1条）');
  const rv1 = r.data.review_id;
  r = await call('review', { action: 'submit', dish_id: 'd3', score: 5, content: 'really tasty', is_anonymous: true });
  assert(r.code === 409 && r.message === '请勿重复评价', '24h 内容指纹去重（第16条）');
  const authorView = (await call('review', { action: 'listByDish', dish_id: 'd3' })).data.list;
  assert(authorView.length === 1 && authorView[0].is_anonymous && !('avatar' in authorView[0]),
    '作者可见待审核且匿名输出不含头像（第1、20条）');

  // 审核台权限与审核（第11、20条）
  assert((await call('moderation', { action: 'listPending' })).code === 403, '学生不能访问待审核队列');
  const pending = (await call('moderation', { action: 'listPending' }));
  assert(pending.code === 403, '越权拦截生效');
  setOpenid('oid_admin');
  assert((await call('moderation', { action: 'listPending' })).data.list.length === 1, '管理员可见待审核');
  // 驳回并检查重提
  r = await call('moderation', { action: 'decide', review_id: rv1, result: 'rejected', reason: '内容过短' });
  assert(r.code === 0, '驳回成功');
  assert((await call('moderation', { action: 'decide', review_id: rv1, result: 'approved' })).code === 400,
    '已审核评价不可重复审核');
  setOpenid('oid_s1');
  const mine = (await call('review', { action: 'listMine' })).data.list;
  assert(mine[0].status === 'rejected' && mine[0].reject_reason === '内容过短', '我的评价显示驳回原因（第11条）');
  r = await call('review', { action: 'submit', dish_id: 'd3', score: 5, content: 'really tasty' });
  assert(r.code === 0, '被驳回后允许重新提交（第16条）');
  const rv2 = r.data.review_id;

  // 幂等键重试
  const idemKey = 'key_once_1';
  const rv3 = (await call('review', { action: 'submit', dish_id: 'd3', score: 4, content: '第二次真实评价', idempotency_key: idemKey })).data.review_id;
  const retry = await call('review', { action: 'submit', dish_id: 'd3', score: 4, content: '第二次真实评价', idempotency_key: idemKey });
  assert(retry.code === 0 && retry.data.review_id === rv3 && retry.data.duplicate, '幂等键重试返回原记录');

  // 审核通过并统计（第4条）
  setOpenid('oid_admin');
  for (const id of [rv2, rv3]) {
    assert((await call('moderation', { action: 'decide', review_id: id, result: 'approved' })).code === 0, '审核通过');
  }
  setOpenid('oid_s1');
  const stat = (await call('rank', { action: 'dishStat', dish_id: 'd3' })).data;
  assert(stat.review_count === 1 && stat.avg_score === 4.5, '去重人数与平均分口径（第4条）');

  // 点赞（第5条）
  const l1 = (await call('interaction', { action: 'toggleLike', review_id: rv2 })).data;
  assert(l1.liked && l1.like_count === 1, '点赞生效');
  const l2 = (await call('interaction', { action: 'toggleLike', review_id: rv2 })).data;
  assert(!l2.liked && l2.like_count === 0, '取消点赞生效');

  // 好评榜排序与剔除（第6、7条）
  const hot = (await call('rank', { action: 'hotList' })).data.list;
  assert(hot.length === 5 && hot[0].dish_id === 'd4', '好评榜按平均分降序（第7条）');
  assert(hot.every((d) => d.review_count >= 3), '仅展示评价数≥3菜品（第7条）');

  // 越权删除与软删除（第6、17条）
  setOpenid('oid_other');
  await call('login', {});
  assert((await call('review', { action: 'delete', review_id: rv2 })).code === 403, '越权删除返回403（第17条）');
  setOpenid('oid_s1');
  assert((await call('review', { action: 'delete', review_id: rv2 })).code === 0, '本人软删除成功');
  assert((await call('review', { action: 'listByDish', dish_id: 'd3' })).data.list.every((r) => r.review_id !== rv2),
    '删除后详情页不再展示（第6条）');
  const statAfter = (await call('rank', { action: 'dishStat', dish_id: 'd3' })).data;
  assert(statAfter.review_count === 1 && statAfter.avg_score === 4, '删除后统计重算（第6条）');

  // 窗口工作台：新增菜品、差评筛选、回复（第8–10条）
  setOpenid('oid_admin');
  const added = await call('merchant', { action: 'addDish', window_id: 'w1', name: '红烧肉', price: '18.50',
    images: [{ file_id: 'cloud://mock-env/dishes/x.jpg', format: 'jpg', size: 1024 }] });
  assert(added.code === 0, '新增菜品成功（第8条）');
  assert((await call('search', { action: 'query', keyword: '红烧肉' })).data.list.length === 1, '新增菜品刷新搜索索引（第8条）');
  store.get('review').push({
    review_id: 'rv_bad_1', dish_id: 'd1', user_id: s1.user_id, score: 2,
    content: '太咸了', image_file_ids: [], is_anonymous: true, status: 'approved',
    reject_reason: '', fingerprint: '2|太咸了', like_count: 0,
    created_at: new Date(), deleted_at: null,
  });
  const bad = (await call('merchant', { action: 'badReviews', window_id: 'w1' })).data.list;
  assert(bad.length >= 1 && bad.every((r) => r.score <= 2), '仅本窗口差评且≤2星（第9条）');
  const replyRes = await call('merchant', { action: 'reply', review_id: bad[0].review_id, op: 'add', content: '已反馈厨师改进' });
  assert(replyRes.code === 0, '窗口回复新增成功（第10条）');
  const replyEdit = await call('merchant', { action: 'reply', review_id: bad[0].review_id,
    reply_id: replyRes.data.reply.reply_id, op: 'edit', content: '已调整配方' });
  assert(replyEdit.code === 0, '窗口回复编辑成功（第10条）');

  // 身份反查留痕（第20条）
  const reveal = await call('moderation', { action: 'revealIdentity', review_id: rv3 });
  assert(reveal.code === 0 && reveal.data.user_id === s1.user_id, '审计反查成功');
  const logs = (await call('moderation', { action: 'listAuditLog' })).data.list;
  assert(logs.some((l) => l.result === 'reveal_identity'), '反查写入审计日志（第20条）');

  // 一键引导初始化（bootstrap）
  mock.reset();
  setOpenid('oid_bootstrap');
  await call('login', {});
  const boot = await call('bootstrap', {});
  assert(boot.code === 0 && boot.data.windows === 6 && boot.data.dishes === 9 && boot.data.reviews_imported === 16,
    'bootstrap 一键初始化目录与示例评价');
  const bootHot = (await call('rank', { action: 'hotList' })).data.list;
  assert(bootHot.length >= 4 && bootHot[0].dish_id === 'd4', 'bootstrap 后好评榜与统计就绪');
  const bootAdmin = (await call('login', {})).data;
  assert(bootAdmin.role === 'sys_admin', 'bootstrap 将当前用户提升为 sys_admin');
  assert((await call('merchant', { action: 'badReviews', window_id: 'w5' })).code === 0, 'bootstrap 后差评口径可用');

  console.log(`全部通过：${passed} 条断言`);
}

main().catch((e) => {
  console.error(e.stack || e.message);
  process.exit(1);
});
