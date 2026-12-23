const {
  cloud, db, _, ok, fail, CODE, getViewer, requireRole,
  fetchAll, sanitizeReview, attachReplies,
} = require('./common');

async function getOwnWindow(viewer, windowId) {
  const target = windowId || viewer.window_id;
  if (!target) return null;
  const res = await db.collection('window').where({ window_id: target }).limit(1).get();
  const win = res.data[0];
  if (!win) return null;
  if (viewer.role !== 'sys_admin' && win.admin_user_id !== viewer.user_id) return null;
  return win;
}

async function addDish(event, viewer) {
  const authErr = requireRole(viewer, ['window_admin', 'sys_admin']);
  if (authErr) return authErr;
  return cloud.callFunction({
    name: 'catalog',
    data: { action: 'addDish', ...event },
  }).then((r) => r.result);
}

async function getWindowReviews(event, viewer) {
  const authErr = requireRole(viewer, ['window_admin', 'sys_admin']);
  if (authErr) return authErr;
  const win = await getOwnWindow(viewer, event.window_id);
  if (!win) return fail(CODE.FORBIDDEN, '无权查看该窗口评价');
  const dishes = await fetchAll('dish', { window_id: win.window_id });
  const dishIds = dishes.map((d) => d.dish_id);
  if (!dishIds.length) return ok({ list: [] });
  const where = {
    dish_id: _.in(dishIds),
    deleted_at: _.eq(null),
    status: 'approved',
  };
  if (event.onlyBad) where.score = _.lte(2);
  const list = await fetchAll('review', where, 'created_at', 'desc');
  const dishMap = {};
  for (const d of dishes) dishMap[d.dish_id] = d.name;
  const replies = await fetchAll('reply', { window_id: win.window_id }, 'created_at', 'asc');
  const sanitized = list.map((r) => ({
    ...sanitizeReview(r, ''),
    dish_name: dishMap[r.dish_id] || '',
    is_mine: false,
    can_delete: false,
  }));
  return ok({ list: attachReplies(sanitized, replies), window_id: win.window_id });
}

async function reply(event, viewer) {
  const authErr = requireRole(viewer, ['window_admin', 'sys_admin']);
  if (authErr) return authErr;
  const rv = await db.collection('review').where({ review_id: event.review_id }).limit(1).get();
  const review = rv.data[0];
  if (!review) return fail(CODE.NOT_FOUND, '评价不存在');
  const dish = await db.collection('dish').where({ dish_id: review.dish_id }).limit(1).get();
  const win = await getOwnWindow(viewer, dish.data[0] ? dish.data[0].window_id : '');
  if (!win) return fail(CODE.FORBIDDEN, '仅同一窗口管理员可操作回复');

  const action = event.op || 'add';
  if (action === 'add') {
    const content = String(event.content || '').trim();
    if (!content) return fail(CODE.INVALID, '请填写回复内容', { field: 'content' });
    if (Array.from(content).length > 300) return fail(CODE.INVALID, '回复不能超过300字', { field: 'content' });
    const replyId = `rp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const doc = {
      reply_id: replyId,
      review_id: event.review_id,
      window_id: win.window_id,
      admin_user_id: viewer.user_id,
      content,
      created_at: new Date(),
      updated_at: new Date(),
      deleted_at: null,
    };
    await db.collection('reply').add({ data: doc });
    return ok({ reply: { reply_id: replyId, content, created_at: doc.created_at, updated_at: doc.updated_at } });
  }
  if (action === 'edit') {
    const content = String(event.content || '').trim();
    if (!content) return fail(CODE.INVALID, '请填写回复内容', { field: 'content' });
    if (Array.from(content).length > 300) return fail(CODE.INVALID, '回复不能超过300字', { field: 'content' });
    const old = await db.collection('reply').where({ reply_id: event.reply_id }).limit(1).get();
    if (!old.data[0] || old.data[0].window_id !== win.window_id) return fail(CODE.FORBIDDEN, '无权编辑该回复');
    await db.collection('reply').where({ reply_id: event.reply_id }).update({
      data: { content, updated_at: new Date() },
    });
    return ok({ reply_id: event.reply_id, content, updated_at: new Date() });
  }
  if (action === 'delete') {
    const old = await db.collection('reply').where({ reply_id: event.reply_id }).limit(1).get();
    if (!old.data[0] || old.data[0].window_id !== win.window_id) return fail(CODE.FORBIDDEN, '无权删除该回复');
    await db.collection('reply').where({ reply_id: event.reply_id }).update({
      data: { deleted_at: new Date() },
    });
    return ok({ reply_id: event.reply_id, deleted: true });
  }
  return fail(CODE.INVALID, '未知回复动作');
}

exports.main = async (event = {}) => {
  const viewer = await getViewer();
  switch (event.action) {
    case 'addDish': return addDish(event, viewer);
    case 'getWindowReviews': return getWindowReviews(event, viewer);
    case 'badReviews': return getWindowReviews({ ...event, onlyBad: true }, viewer);
    case 'reply': return reply(event, viewer);
    default: return fail(CODE.INVALID, '未知 action');
  }
};
