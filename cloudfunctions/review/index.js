const {
  cloud, db, _, ok, fail, CODE, getViewer, requireUser,
  normalizeContent, countChars, validateImages, fetchAll,
  sanitizeReview, getLikedReviewIds, attachReplies, rebuildDishStat,
} = require('./common');

async function getProfiles(userIds) {
  const unique = Array.from(new Set(userIds));
  if (!unique.length) return {};
  const users = await fetchAll('user', { user_id: _.in(unique) });
  const map = {};
  for (const u of users) map[u.user_id] = u;
  return map;
}

async function uploadImages(images) {
  const fileIds = [];
  const records = [];
  for (let i = 0; i < images.length; i++) {
    const img = images[i];
    const format = String(img.format || '').toLowerCase().replace(/^image\//, '');
    const ext = format === 'jpeg' ? 'jpg' : format;
    let fileId = img.file_id;
    if (!fileId && img.base64) {
      const upload = await cloud.uploadFile({
        cloudPath: `reviews/${Date.now()}_${i}_${Math.random().toString(36).slice(2, 8)}.${ext}`,
        fileContent: Buffer.from(img.base64, 'base64'),
      });
      fileId = upload.fileID;
    }
    if (fileId) {
      fileIds.push(fileId);
      records.push({
        review_id: '',
        file_id: fileId,
        format: ext,
        size_kb: Math.ceil(Number(img.size || 0) / 1024),
        sort_no: i,
      });
    }
  }
  return { fileIds, records };
}

async function submit(event, viewer) {
  const authErr = requireUser(viewer);
  if (authErr) return authErr;
  const content = String(event.content || '');
  if (!normalizeContent(content)) {
    return fail(CODE.INVALID, '请填写评价内容', { field: 'content', focus: true });
  }
  if (countChars(content) > 300) {
    return fail(CODE.INVALID, '300/300：评价内容不能超过300字', { field: 'content', limit: 300 });
  }
  const imgErr = validateImages(event.images);
  if (imgErr) return imgErr;
  const score = Number(event.score);
  if (!Number.isInteger(score) || score < 1 || score > 5) {
    return fail(CODE.INVALID, '请选择1–5星评分', { field: 'score' });
  }
  const dish = await db.collection('dish').where({ dish_id: event.dish_id }).limit(1).get();
  if (!dish.data[0]) return fail(CODE.NOT_FOUND, '菜品不存在');
  if (dish.data[0].status !== 'on') return fail(CODE.INVALID, '该菜品已下架，暂不可评价');

  if (event.idempotency_key) {
    const idem = await db.collection('review').where({
      user_id: viewer.user_id,
      idempotency_key: event.idempotency_key,
    }).limit(1).get();
    if (idem.data.length) return ok({ review_id: idem.data[0].review_id, status: idem.data[0].status, duplicate: true });
  }

  const fingerprint = `${score}|${normalizeContent(content)}`;
  const since = new Date(Date.now() - 24 * 3600 * 1000);
  const dup = await db.collection('review').where({
    dish_id: event.dish_id,
    user_id: viewer.user_id,
    fingerprint,
    status: _.neq('rejected'),
    created_at: _.gte(since),
    deleted_at: _.eq(null),
  }).limit(1).get();
  if (dup.data.length) {
    return fail(CODE.DUPLICATE, '请勿重复评价', { field: 'content' });
  }

  const { fileIds, records } = await uploadImages(event.images || []);
  const reviewId = `rv_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const review = {
    review_id: reviewId,
    dish_id: event.dish_id,
    user_id: viewer.user_id,
    score,
    content,
    image_file_ids: fileIds,
    is_anonymous: !!event.is_anonymous,
    status: 'pending',
    reject_reason: '',
    fingerprint,
    idempotency_key: event.idempotency_key || '',
    like_count: 0,
    created_at: new Date(),
    deleted_at: null,
  };
  await db.collection('review').add({ data: review });
  for (const rec of records) {
    await db.collection('review_image').add({ data: { ...rec, review_id: reviewId } });
  }
  return ok({ review_id: reviewId, status: 'pending', created_at: review.created_at, position: 1 });
}

async function listByDish(event, viewer) {
  if (!event.dish_id) return fail(CODE.INVALID, '缺少 dish_id');
  const viewerId = viewer ? viewer.user_id : '';
  const all = await fetchAll('review', { dish_id: event.dish_id, deleted_at: _.eq(null) }, 'created_at', 'desc');
  const visible = all.filter((r) =>
    (r.status === 'approved') || (viewerId && r.user_id === viewerId && r.status === 'pending')
  );
  const profiles = await getProfiles(visible.map((r) => r.user_id));
  const replies = await fetchAll('reply', {}, 'created_at', 'asc');
  const likedIds = await getLikedReviewIds(viewerId, visible.map((r) => r.review_id));
  const list = attachReplies(visible.map((r) => ({
    ...sanitizeReview(r, viewerId, profiles[r.user_id]),
    liked: likedIds.has(r.review_id),
  })), replies);
  const dishRes = await db.collection('dish').where({ dish_id: event.dish_id }).limit(1).get();
  const dish = dishRes.data[0];
  return ok({
    list,
    stat: dish ? { avg_score: dish.avg_score, review_count: dish.review_count } : { avg_score: null, review_count: 0 },
  });
}

async function listMine(viewer) {
  const authErr = requireUser(viewer);
  if (authErr) return authErr;
  const list = await fetchAll('review', { user_id: viewer.user_id, deleted_at: _.eq(null) }, 'created_at', 'desc');
  const dishes = await fetchAll('dish', {});
  const dishMap = {};
  for (const d of dishes) dishMap[d.dish_id] = d;
  return ok({
    list: list.map((r) => ({
      ...sanitizeReview(r, viewer.user_id, viewer),
      like_count: r.like_count || 0,
      dish_name: dishMap[r.dish_id] ? dishMap[r.dish_id].name : '已下架菜品',
    })),
  });
}

async function remove(event, viewer) {
  const authErr = requireUser(viewer);
  if (authErr) return authErr;
  const res = await db.collection('review').where({ review_id: event.review_id }).limit(1).get();
  const review = res.data[0];
  if (!review) return fail(CODE.NOT_FOUND, '评价不存在');
  if (review.user_id !== viewer.user_id) return fail(CODE.FORBIDDEN, '无权限删除他人评价');
  if (review.deleted_at) return ok({ review_id: event.review_id, deleted: true });
  await db.collection('review').where({ review_id: event.review_id }).update({
    data: { deleted_at: new Date() },
  });
  const stat = await rebuildDishStat(review.dish_id);
  return ok({ review_id: event.review_id, deleted: true, stat });
}

exports.main = async (event = {}) => {
  const viewer = await getViewer();
  switch (event.action) {
    case 'submit': return submit(event, viewer);
    case 'listByDish': return listByDish(event, viewer);
    case 'listMine': return listMine(viewer);
    case 'delete': return remove(event, viewer);
    default: return fail(CODE.INVALID, '未知 action');
  }
};
