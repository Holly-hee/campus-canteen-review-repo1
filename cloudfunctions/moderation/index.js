const {
  db, _, ok, fail, CODE, getViewer, requireRole,
  fetchAll, sanitizeReview, rebuildDishStat, recordAudit,
} = require('./common');

async function listPending(viewer) {
  const authErr = requireRole(viewer, ['sys_admin']);
  if (authErr) return authErr;
  const list = await fetchAll('review', { status: 'pending', deleted_at: _.eq(null) }, 'created_at', 'desc');
  const dishes = await fetchAll('dish', {});
  const dishMap = {};
  for (const d of dishes) dishMap[d.dish_id] = d.name;
  return ok({
    list: list.map((r) => ({
      ...sanitizeReview(r, ''),
      dish_name: dishMap[r.dish_id] || '未知菜品',
    })),
  });
}

async function decide(event, viewer) {
  const authErr = requireRole(viewer, ['sys_admin']);
  if (authErr) return authErr;
  const result = event.result;
  if (!['approved', 'rejected'].includes(result)) {
    return fail(CODE.INVALID, '审核结论必须为 approved 或 rejected');
  }
  const reason = String(event.reason || '').trim();
  if (result === 'rejected' && !reason) {
    return fail(CODE.INVALID, '请填写驳回原因', { field: 'reason' });
  }
  const res = await db.collection('review').where({ review_id: event.review_id }).limit(1).get();
  const review = res.data[0];
  if (!review) return fail(CODE.NOT_FOUND, '评价不存在');
  if (review.status !== 'pending') return fail(CODE.INVALID, '该评价已审核，不能重复操作');
  await db.collection('review').where({ review_id: event.review_id }).update({
    data: { status: result, reject_reason: result === 'rejected' ? reason : '' },
  });
  await recordAudit(event.review_id, viewer.user_id, result, reason);
  const stat = await rebuildDishStat(review.dish_id);
  return ok({ review_id: event.review_id, status: result, reject_reason: reason, stat });
}

async function listAuditLog(viewer) {
  const authErr = requireRole(viewer, ['sys_admin']);
  if (authErr) return authErr;
  const list = await fetchAll('audit_log', {}, 'created_at', 'desc');
  return ok({ list });
}

async function revealIdentity(event, viewer) {
  const authErr = requireRole(viewer, ['sys_admin']);
  if (authErr) return authErr;
  const res = await db.collection('review').where({ review_id: event.review_id }).limit(1).get();
  const review = res.data[0];
  if (!review) return fail(CODE.NOT_FOUND, '评价不存在');
  const u = await db.collection('user').where({ user_id: review.user_id }).limit(1).get();
  await recordAudit(event.review_id, viewer.user_id, 'reveal_identity', '审计反查匿名评价身份');
  return ok({
    review_id: event.review_id,
    user_id: review.user_id,
    nickname: u.data[0] ? u.data[0].nickname : '',
    openid_tail: u.data[0] ? String(u.data[0].openid).slice(-6) : '',
  });
}

exports.main = async (event = {}) => {
  const viewer = await getViewer();
  switch (event.action) {
    case 'listPending': return listPending(viewer);
    case 'decide': return decide(event, viewer);
    case 'listAuditLog': return listAuditLog(viewer);
    case 'revealIdentity': return revealIdentity(event, viewer);
    default: return fail(CODE.INVALID, '未知 action');
  }
};
