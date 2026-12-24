const tcb = require('@cloudbase/node-sdk');
const app = tcb.init({ env: tcb.SYMBOL_CURRENT_ENV });
const cloud = {
  DYNAMIC_CURRENT_ENV: tcb.SYMBOL_CURRENT_ENV,
  init() {},
  database: () => { const d = app.database(); if (!d.createCollection) d.createCollection = async () => ({}); return d; },
  getWXContext: () => ({ OPENID: process.env.WX_OPENID || '', APPID: process.env.WX_APPID || '', UNIONID: process.env.WX_UNIONID || '' }),
  callFunction: (args) => app.callFunction(args),
  uploadFile: (args) => app.uploadFile(args),
  getTempFileURL: (args) => app.getTempFileURL(args),
  downloadFile: (args) => app.downloadFile(args),
};
const db = cloud.database();
const _ = db.command;

const CODE = {
  OK: 0,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  INVALID: 400,
  NOT_FOUND: 404,
  DUPLICATE: 409,
  NETWORK: 503,
};

function ok(data = {}) {
  return { code: CODE.OK, message: 'ok', data };
}

function fail(code, message, extra = {}) {
  return { code, message, ...extra };
}

async function getViewer() {
  const { OPENID } = cloud.getWXContext();
  if (!OPENID) return null;
  const res = await db.collection('user').where({ openid: OPENID }).limit(1).get();
  return res.data[0] || null;
}

function requireUser(viewer) {
  return viewer ? null : fail(CODE.UNAUTHORIZED, '请先登录', { needLogin: true });
}

function requireRole(viewer, roles) {
  const authErr = requireUser(viewer);
  if (authErr) return authErr;
  if (!roles.includes(viewer.role)) {
    return fail(CODE.FORBIDDEN, '无权限执行该操作');
  }
  return null;
}

function normalizeContent(text) {
  return String(text || '').trim().replace(/\s+/g, ' ');
}

function countChars(text) {
  return Array.from(String(text || '')).length;
}

function validateImages(images) {
  const list = Array.isArray(images) ? images : [];
  if (list.length > 3) {
    return fail(CODE.INVALID, '支持jpg/png、单张≤5MB、最多3张', { field: 'images' });
  }
  for (const img of list) {
    const format = String(img.format || '').toLowerCase().replace(/^image\//, '');
    if (!['jpg', 'jpeg', 'png'].includes(format)) {
      return fail(CODE.INVALID, '支持jpg/png、单张≤5MB、最多3张', { field: 'images' });
    }
    const sizeBytes = Number(img.size || 0);
    if (sizeBytes > 5 * 1024 * 1024) {
      return fail(CODE.INVALID, '支持jpg/png、单张≤5MB、最多3张', { field: 'images' });
    }
  }
  return null;
}

function validatePrice(price) {
  const n = Number(price);
  if (!Number.isFinite(n) || n <= 0) {
    return fail(CODE.INVALID, '价格必须大于0', { field: 'price' });
  }
  return null;
}

async function fetchAll(collectionName, where = {}, orderField = null, order = 'asc') {
  const col = db.collection(collectionName);
  let query = col.where(where);
  if (orderField) query = query.orderBy(orderField, order);
  const countRes = await col.where(where).count();
  const total = countRes.total;
  const pageSize = 100;
  const pages = Math.ceil(total / pageSize);
  if (pages <= 1) return (await query.limit(pageSize).get()).data;
  const tasks = [];
  for (let i = 0; i < pages; i++) {
    tasks.push(query.skip(i * pageSize).limit(pageSize).get());
  }
  const results = await Promise.all(tasks);
  return results.reduce((acc, r) => acc.concat(r.data), []);
}

async function writeSearchIndex(type, refId, name, extra = {}) {
  const docId = `${type}_${refId}`;
  const doc = {
    doc_id: docId,
    type,
    ref_id: refId,
    name: String(name || ''),
    window_id: extra.window_id || '',
    canteen_id: extra.canteen_id || '',
    status: extra.status || 'on',
    updated_at: new Date(),
  };
  await db.collection('search_index').doc(docId).set({ data: doc });
}

async function removeSearchIndex(type, refId) {
  await db.collection('search_index').doc(`${type}_${refId}`).remove().catch(() => {});
}

async function getLikedReviewIds(viewerUserId, reviewIds) {
  if (!viewerUserId || !reviewIds.length) return new Set();
  const records = await fetchAll('like_record', {
    user_id: viewerUserId,
    review_id: _.in(reviewIds),
  });
  return new Set(records.map((r) => r.review_id));
}

function sanitizeReview(review, viewerUserId, profile = null) {
  const anonymous = !!review.is_anonymous;
  const out = {
    review_id: review.review_id,
    dish_id: review.dish_id,
    score: review.score,
    content: review.content,
    image_file_ids: review.image_file_ids || [],
    is_anonymous: anonymous,
    status: review.status,
    reject_reason: review.reject_reason || '',
    like_count: review.like_count || 0,
    created_at: review.created_at,
    deleted_at: review.deleted_at || null,
    is_mine: review.user_id === viewerUserId,
    can_delete: review.user_id === viewerUserId && !review.deleted_at,
  };
  if (!anonymous) {
    out.nickname = (profile && profile.nickname) || '同学';
    out.avatar = (profile && profile.avatar) || '';
  } else {
    out.nickname = '匿名用户';
  }
  return out;
}

function attachReplies(reviews, replies) {
  const map = {};
  for (const r of replies) {
    if (r.deleted_at) continue;
    (map[r.review_id] = map[r.review_id] || []).push({
      reply_id: r.reply_id,
      content: r.content,
      created_at: r.created_at,
      updated_at: r.updated_at,
    });
  }
  return reviews.map((r) => ({ ...r, replies: map[r.review_id] || [] }));
}

async function rebuildDishStat(dishId) {
  const valid = await fetchAll('review', {
    dish_id: dishId,
    status: 'approved',
    deleted_at: _.eq(null),
  });
  const voters = new Set(valid.map((r) => r.user_id));
  let avgScore = null;
  if (valid.length > 0) {
    const sum = valid.reduce((acc, r) => acc + Number(r.score), 0);
    avgScore = Math.round((sum / valid.length) * 10) / 10;
  }
  const stat = { avg_score: avgScore, review_count: voters.size };
  await db.collection('dish').where({ dish_id: dishId }).update({ data: stat }).catch(() => {});
  return stat;
}

async function buildHotList() {
  const dishes = await fetchAll('dish', { status: 'on' });
  const candidates = dishes.filter((d) => Number(d.review_count || 0) >= 3 && d.avg_score !== null && d.avg_score !== undefined);
  candidates.sort((a, b) => {
    if (b.avg_score !== a.avg_score) return b.avg_score - a.avg_score;
    if (b.review_count !== a.review_count) return b.review_count - a.review_count;
    return String(a.dish_id).localeCompare(String(b.dish_id));
  });
  return candidates.map((d) => ({
    dish_id: d.dish_id,
    window_id: d.window_id,
    name: d.name,
    price: d.price,
    image_file_ids: d.image_file_ids || [],
    avg_score: d.avg_score,
    review_count: d.review_count,
  }));
}

async function recordAudit(reviewId, adminId, result, reason = '') {
  await db.collection('audit_log').add({
    data: {
      log_id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      review_id: reviewId,
      admin_id: adminId,
      result,
      reason,
      created_at: new Date(),
    },
  });
}

module.exports = {
  cloud,
  db,
  _,
  CODE,
  ok,
  fail,
  getViewer,
  requireUser,
  requireRole,
  normalizeContent,
  countChars,
  validateImages,
  validatePrice,
  fetchAll,
  writeSearchIndex,
  removeSearchIndex,
  sanitizeReview,
  getLikedReviewIds,
  attachReplies,
  rebuildDishStat,
  buildHotList,
  recordAudit,
};
