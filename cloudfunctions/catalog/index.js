const {
  db, _, ok, fail, CODE, getViewer, requireRole,
  fetchAll, validatePrice, validateImages, writeSearchIndex, removeSearchIndex,
} = require('./common');

async function getCanteens() {
  const list = await fetchAll('canteen', {}, 'sort_no', 'asc');
  return ok({ list });
}

async function getWindows(event) {
  const where = { status: 'on' };
  if (event.canteen_id) where.canteen_id = event.canteen_id;
  const list = await fetchAll('window', where, 'sort_no', 'asc');
  return ok({ list });
}

async function getDishes(event) {
  if (!event.window_id) return fail(CODE.INVALID, '缺少 window_id', { field: 'window_id' });
  const list = await fetchAll('dish', { window_id: event.window_id, status: 'on' });
  list.sort((a, b) => String(a.dish_id).localeCompare(String(b.dish_id)));
  return ok({ list });
}

async function getDish(event) {
  if (!event.dish_id) return fail(CODE.INVALID, '缺少 dish_id', { field: 'dish_id' });
  const res = await db.collection('dish').where({ dish_id: event.dish_id }).limit(1).get();
  const dish = res.data[0];
  if (!dish) return fail(CODE.NOT_FOUND, '菜品不存在');
  const w = await db.collection('window').where({ window_id: dish.window_id }).limit(1).get();
  return ok({ dish, window: w.data[0] || null });
}

async function addDish(event, viewer) {
  const authErr = requireRole(viewer, ['window_admin', 'sys_admin']);
  if (authErr) return authErr;
  const name = String(event.name || '').trim();
  if (!name) return fail(CODE.INVALID, '请填写菜品名称', { field: 'name' });
  const priceErr = validatePrice(event.price);
  if (priceErr) return priceErr;
  const imgErr = validateImages(event.images);
  if (imgErr) return imgErr;
  const windowId = viewer.role === 'sys_admin' && event.window_id ? event.window_id : viewer.window_id;
  if (!windowId) return fail(CODE.FORBIDDEN, '未绑定窗口');
  const win = await db.collection('window').where({ window_id: windowId }).limit(1).get();
  if (!win.data[0]) return fail(CODE.NOT_FOUND, '窗口不存在');
  if (viewer.role === 'window_admin' && win.data[0].admin_user_id !== viewer.user_id) {
    return fail(CODE.FORBIDDEN, '无权操作其他窗口');
  }
  const dishId = `dish_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const dish = {
    dish_id: dishId,
    window_id: windowId,
    name,
    price: Number(event.price).toFixed(2),
    image_file_ids: (event.images || []).map((i) => i.file_id),
    status: 'on',
    avg_score: null,
    review_count: 0,
    created_at: new Date(),
  };
  await db.collection('dish').add({ data: dish });
  await writeSearchIndex('dish', dishId, name, {
    window_id: windowId,
    canteen_id: win.data[0].canteen_id,
    status: 'on',
  });
  return ok({ dish_id: dishId, status: 'on', price: dish.price });
}

async function setDishStatus(event, viewer) {
  const authErr = requireRole(viewer, ['window_admin', 'sys_admin']);
  if (authErr) return authErr;
  const res = await db.collection('dish').where({ dish_id: event.dish_id }).limit(1).get();
  const dish = res.data[0];
  if (!dish) return fail(CODE.NOT_FOUND, '菜品不存在');
  const win = await db.collection('window').where({ window_id: dish.window_id }).limit(1).get();
  if (viewer.role === 'window_admin' && (!win.data[0] || win.data[0].admin_user_id !== viewer.user_id)) {
    return fail(CODE.FORBIDDEN, '无权操作其他窗口');
  }
  const status = event.status === 'off' ? 'off' : 'on';
  await db.collection('dish').where({ dish_id: event.dish_id }).update({ data: { status } });
  if (status === 'on') {
    await writeSearchIndex('dish', dish.dish_id, dish.name, {
      window_id: dish.window_id,
      canteen_id: win.data[0] ? win.data[0].canteen_id : '',
      status,
    });
  } else {
    await removeSearchIndex('dish', dish.dish_id);
  }
  return ok({ dish_id: event.dish_id, status });
}

exports.main = async (event = {}) => {
  const viewer = await getViewer();
  switch (event.action) {
    case 'getCanteens': return getCanteens();
    case 'getWindows': return getWindows(event);
    case 'getDishes': return getDishes(event);
    case 'getDish': return getDish(event);
    case 'addDish': return addDish(event, viewer);
    case 'setDishStatus': return setDishStatus(event, viewer);
    default: return fail(CODE.INVALID, '未知 action');
  }
};
