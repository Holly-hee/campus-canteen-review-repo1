const {
  db, _, ok, fail, CODE, fetchAll,
} = require('./common');

function escapeRegex(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

exports.main = async (event = {}) => {
  const keyword = String(event.keyword || '').trim();
  if (!keyword) return ok({ list: [], empty: true });
  const docs = await fetchAll('search_index', { status: 'on' });
  const re = new RegExp(escapeRegex(keyword), 'i');
  const matched = docs.filter((d) => re.test(d.name));
  matched.sort((a, b) => {
    const aStart = a.name.startsWith(keyword) ? 0 : 1;
    const bStart = b.name.startsWith(keyword) ? 0 : 1;
    if (aStart !== bStart) return aStart - bStart;
    if (a.type !== b.type) return a.type === 'dish' ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
  return ok({
    keyword,
    list: matched.map((d) => ({
      type: d.type,
      id: d.ref_id,
      name: d.name,
      window_id: d.window_id || '',
      canteen_id: d.canteen_id || '',
    })),
    empty: matched.length === 0,
  });
};
