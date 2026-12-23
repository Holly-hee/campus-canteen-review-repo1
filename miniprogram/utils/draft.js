const TTL = 24 * 3600 * 1000;
const keyOf = (dishId) => `draft:${dishId}`;

function saveDraft(dishId, data) {
  wx.setStorageSync(keyOf(dishId), {
    score: data.score || 0,
    content: data.content || '',
    images: data.images || [],
    is_anonymous: !!data.is_anonymous,
    saved_at: Date.now(),
  });
}

function getDraft(dishId) {
  const draft = wx.getStorageSync(keyOf(dishId));
  if (!draft) return null;
  if (Date.now() - Number(draft.saved_at || 0) > TTL) {
    clearDraft(dishId);
    return null;
  }
  return draft;
}

function clearDraft(dishId) {
  wx.removeStorageSync(keyOf(dishId));
}

module.exports = { saveDraft, getDraft, clearDraft };
