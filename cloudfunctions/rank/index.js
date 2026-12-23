const {
  db, ok, fail, CODE, getViewer, requireRole,
  rebuildDishStat, buildHotList, fetchAll,
} = require('./common');

exports.main = async (event = {}) => {
  const viewer = await getViewer();
  switch (event.action) {
    case 'dishStat': {
      if (!event.dish_id) return fail(CODE.INVALID, '缺少 dish_id');
      const res = await db.collection('dish').where({ dish_id: event.dish_id }).limit(1).get();
      const dish = res.data[0];
      if (!dish) return fail(CODE.NOT_FOUND, '菜品不存在');
      return ok({
        avg_score: dish.avg_score === undefined ? null : dish.avg_score,
        review_count: dish.review_count || 0,
      });
    }
    case 'hotList': {
      const list = await buildHotList();
      return ok({ list });
    }
    case 'rebuildDishStat': {
      const authErr = requireRole(viewer, ['window_admin', 'sys_admin']);
      if (authErr) return authErr;
      if (!event.dish_id) return fail(CODE.INVALID, '缺少 dish_id');
      return ok({ dish_id: event.dish_id, stat: await rebuildDishStat(event.dish_id) });
    }
    case 'reconcile': {
      const authErr = requireRole(viewer, ['sys_admin']);
      if (authErr) return authErr;
      const dishes = await fetchAll('dish', {});
      for (const d of dishes) await rebuildDishStat(d.dish_id);
      return ok({ checked: dishes.length });
    }
    default: return fail(CODE.INVALID, '未知 action');
  }
};
