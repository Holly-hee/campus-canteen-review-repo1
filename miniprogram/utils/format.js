function formatPrice(price) {
  const n = Number(price);
  return Number.isFinite(n) ? n.toFixed(2) : '0.00';
}

function countChars(text) {
  return Array.from(String(text || '')).length;
}

function normalizeContent(text) {
  return String(text || '').trim().replace(/\s+/g, ' ');
}

function formatTime(value) {
  if (!value) return '';
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  const pad = (n) => (n < 10 ? '0' + n : '' + n);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function displayNickname(review) {
  return review.is_anonymous ? '匿名用户' : (review.nickname || '同学');
}

function idempotencyKey(dishId, score, content) {
  return `${dishId}_${score}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

module.exports = { formatPrice, countChars, normalizeContent, formatTime, displayNickname, idempotencyKey };
