const KEY = 'session:user';
const LOGOUT_FLAG = 'session:logged_out';

function getSession() {
  return wx.getStorageSync(KEY) || null;
}

function isLoggedIn() {
  const u = getSession();
  return !!(u && u.user_id);
}

function setSession(user) {
  wx.removeStorageSync(LOGOUT_FLAG);
  wx.setStorageSync(KEY, user);
}

function clearSession() {
  wx.removeStorageSync(KEY);
}

function logout() {
  clearSession();
  wx.setStorageSync(LOGOUT_FLAG, '1');
}

function wasLoggedOut() {
  return wx.getStorageSync(LOGOUT_FLAG) === '1';
}

function restoreSession() {
  if (wasLoggedOut()) return Promise.resolve(null);
  const cloud = require('./cloud');
  return cloud.call('login', { skipNetworkCheck: true, skipAuthRedirect: true })
    .then((user) => {
      setSession(user);
      return user;
    })
    .catch(() => getSession());
}

function login(profile = {}) {
  const cloud = require('./cloud');
  return cloud.call('login', { ...profile, skipAuthRedirect: true }).then((user) => {
    setSession(user);
    return user;
  });
}

function requireLogin(redirectUrl) {
  if (isLoggedIn()) return true;
  const url = redirectUrl
    ? `/pages/login/index?redirect=${encodeURIComponent(redirectUrl)}`
    : '/pages/login/index';
  wx.navigateTo({ url });
  return false;
}

function canAccessAdmin(user) {
  return user && (user.role === 'window_admin' || user.role === 'sys_admin');
}

module.exports = {
  getSession, isLoggedIn, setSession, clearSession, logout, wasLoggedOut,
  restoreSession, login, requireLogin, canAccessAdmin,
};
