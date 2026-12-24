const {
  cloud, db, ok, fail, CODE, getViewer,
  writeSearchIndex, rebuildDishStat,
} = require('./common');
const SEED = require('./seed');

const CANTEENS = [
  { canteen_id: 'c1', name: '一食堂', sort_no: 1 },
  { canteen_id: 'c2', name: '二食堂', sort_no: 2 },
  { canteen_id: 'c3', name: '清真食堂', sort_no: 3 },
];

const WINDOWS = [
  { window_id: 'w1', canteen_id: 'c1', name: '川味小炒', sort_no: 1, status: 'on', admin_user_id: 'u_admin_w1' },
  { window_id: 'w2', canteen_id: 'c1', name: '面点窗口', sort_no: 2, status: 'on', admin_user_id: 'u_admin_w2' },
  { window_id: 'w3', canteen_id: 'c1', name: '轻食沙拉', sort_no: 3, status: 'on', admin_user_id: 'u_admin_w3' },
  { window_id: 'w4', canteen_id: 'c2', name: '粤式烧腊', sort_no: 1, status: 'on', admin_user_id: 'u_admin_w4' },
  { window_id: 'w5', canteen_id: 'c2', name: '麻辣香锅', sort_no: 2, status: 'on', admin_user_id: 'u_admin_w5' },
  { window_id: 'w6', canteen_id: 'c3', name: '清真拉面', sort_no: 1, status: 'on', admin_user_id: 'u_admin_w6' },
];

const DISHES = [
  { dish_id: 'd1', window_id: 'w1', name: '麻婆豆腐', price: '8.00', image_file_ids: [], status: 'on', avg_score: 4.5, review_count: 4 },
  { dish_id: 'd2', window_id: 'w1', name: '宫保鸡丁', price: '12.00', image_file_ids: [], status: 'on', avg_score: 4.3, review_count: 3 },
  { dish_id: 'd3', window_id: 'w1', name: '水煮肉片', price: '18.00', image_file_ids: [], status: 'on', avg_score: null, review_count: 0 },
  { dish_id: 'd4', window_id: 'w2', name: '牛肉拉面', price: '10.00', image_file_ids: [], status: 'on', avg_score: 4.7, review_count: 3 },
  { dish_id: 'd5', window_id: 'w2', name: '韭菜鸡蛋饺子', price: '7.50', image_file_ids: [], status: 'on', avg_score: null, review_count: 0 },
  { dish_id: 'd6', window_id: 'w3', name: '鸡胸肉沙拉', price: '15.00', image_file_ids: [], status: 'on', avg_score: 4.0, review_count: 3 },
  { dish_id: 'd7', window_id: 'w4', name: '叉烧饭', price: '16.00', image_file_ids: [], status: 'on', avg_score: null, review_count: 0 },
  { dish_id: 'd8', window_id: 'w5', name: '香锅自选', price: '20.00', image_file_ids: [], status: 'on', avg_score: 3.7, review_count: 3 },
  { dish_id: 'd9', window_id: 'w6', name: '清汤牛肉面', price: '12.00', image_file_ids: [], status: 'on', avg_score: null, review_count: 0 },
];

async function upsert(collectionName, key, doc) {
  const r = await db.collection(collectionName).where({ [key]: doc[key] }).update({ data: { ...doc, updated_at: new Date() } });
  if (!r.stats || r.stats.updated === 0) {
    await db.collection(collectionName).add({ data: { ...doc, updated_at: new Date() } });
  }
}

const COLLECTIONS = [
  'user', 'canteen', 'window', 'dish', 'review', 'review_image',
  'like_record', 'reply', 'audit_log', 'search_index',
];

exports.main = async (event = {}) => {
  const viewer = await getViewer();

  // 自动创建全部集合（已存在则忽略）
  const created = [];
  for (const name of COLLECTIONS) {
    try {
      await db.createCollection(name);
      created.push(name);
    } catch (e) {
      if (!/already exists|exist|已存在/i.test(String(e.message || e))) throw e;
    }
  }

  // 将当前调用者（或指定 openid 的用户）提升为 sys_admin，便于立即体验审核台与工作台
  let adminUserId = '';
  if (viewer) {
    adminUserId = viewer.user_id;
    await db.collection('user').where({ user_id: viewer.user_id }).update({
      data: { role: 'sys_admin', nickname: viewer.nickname || '管理员' },
    });
  } else if (event.openid) {
    const found = await db.collection('user').where({ openid: event.openid }).limit(1).get();
    adminUserId = found.data[0] ? found.data[0].user_id : '';
    if (adminUserId) {
      await db.collection('user').where({ user_id: adminUserId }).update({
        data: { role: 'sys_admin' },
      });
    }
  }

  for (const c of CANTEENS) await upsert('canteen', 'canteen_id', c);
  for (const w of WINDOWS) {
    await upsert('window', 'window_id', w);
    await writeSearchIndex('window', w.window_id, w.name, { canteen_id: w.canteen_id, status: w.status });
  }
  for (const d of DISHES) {
    await upsert('dish', 'dish_id', d);
    const win = WINDOWS.find((w) => w.window_id === d.window_id);
    await writeSearchIndex('dish', d.dish_id, d.name, {
      window_id: d.window_id,
      canteen_id: win ? win.canteen_id : '',
      status: d.status,
    });
  }

  let imported = 0;
  for (const s of SEED.reviews) {
    const exists = await db.collection('review').where({ review_id: s.review_id }).limit(1).get();
    if (exists.data.length) continue;
    await db.collection('review').add({
      data: { ...s, created_at: new Date(s.created_at) },
    });
    imported++;
  }
  const touched = Array.from(new Set(SEED.reviews.map((s) => s.dish_id)));
  for (const id of touched) await rebuildDishStat(id);

  return ok({
    canteens: CANTEENS.length,
    windows: WINDOWS.length,
    dishes: DISHES.length,
    reviews_imported: imported,
    collections_created: created,
    admin_user_id: adminUserId,
  });
};
