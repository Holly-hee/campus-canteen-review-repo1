const {
  db, _, ok, fail, CODE, getViewer, requireUser,
} = require('./common');

exports.main = async (event = {}) => {
  const viewer = await getViewer();
  const authErr = requireUser(viewer);
  if (authErr) return authErr;
  const { review_id } = event;
  if (!review_id) return fail(CODE.INVALID, '缺少 review_id');

  const res = await db.collection('review').where({ review_id }).limit(1).get();
  const review = res.data[0];
  if (!review || review.deleted_at || review.status !== 'approved') {
    return fail(CODE.NOT_FOUND, '评价不可点赞');
  }
  const existing = await db.collection('like_record').where({
    review_id,
    user_id: viewer.user_id,
  }).limit(1).get();

  if (existing.data.length) {
    const removed = await db.collection('like_record').where({ like_id: existing.data[0].like_id }).remove();
    if (removed.stats && removed.stats.removed > 0) {
      await db.collection('review').where({ review_id }).update({ data: { like_count: _.inc(-1) } });
    }
    const after = await db.collection('review').where({ review_id }).limit(1).get();
    const likeCount = Math.max(0, Number(after.data[0].like_count || 0));
    if (likeCount !== after.data[0].like_count) {
      await db.collection('review').where({ review_id }).update({ data: { like_count: likeCount } });
    }
    return ok({ liked: false, like_count: likeCount });
  }

  try {
    await db.collection('like_record').add({
      data: {
        like_id: `lk_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        review_id,
        user_id: viewer.user_id,
        created_at: new Date(),
      },
    });
  } catch (e) {
    return fail(CODE.DUPLICATE, '请勿重复点赞');
  }
  await db.collection('review').where({ review_id }).update({ data: { like_count: _.inc(1) } });
  const after = await db.collection('review').where({ review_id }).limit(1).get();
  return ok({ liked: true, like_count: after.data[0].like_count });
};
