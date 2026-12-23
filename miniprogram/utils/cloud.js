const auth = require('./auth');

function networkAvailable() {
  return new Promise((resolve) => {
    wx.getNetworkType({
      success(res) { resolve(res.networkType !== 'none'); },
      fail() { resolve(false); },
    });
  });
}

async function call(name, data = {}, options = {}) {
  if (!options.skipNetworkCheck && !(await networkAvailable())) {
    const err = new Error('网络异常，请检查网络后重试');
    err.code = 503;
    err.isNetworkError = true;
    throw err;
  }
  let res;
  try {
    res = await wx.cloud.callFunction({ name, data });
  } catch (e) {
    const err = new Error('网络异常，请检查网络后重试');
    err.code = 503;
    err.isNetworkError = true;
    throw err;
  }
  const result = (res && res.result) || { code: -1, message: '云函数无响应' };
  if (result.needLogin && !options.skipAuthRedirect) {
    auth.clearSession();
    const pages = getCurrentPages();
    const cur = pages.length ? pages[pages.length - 1].route : '';
    if (cur !== 'pages/login/index') {
      wx.navigateTo({ url: `/pages/login/index?redirect=${encodeURIComponent('/' + cur)}` });
    }
  }
  if (result.code !== 0) {
    const err = new Error(result.message || '请求失败');
    Object.assign(err, result);
    throw err;
  }
  return result.data;
}

module.exports = { call, networkAvailable };
