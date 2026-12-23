const auth = require('./utils/auth');

App({
  globalData: {
    user: null,
    env: '',
  },
  onLaunch() {
    if (!wx.cloud) {
      console.error('请使用 2.30 及以上基础库以使用云能力');
      return;
    }
    wx.cloud.init({ traceUser: true });
    this.globalData.env = wx.cloud.CURRENT_ENV || '';
    auth.restoreSession();
  },
  onShow() {
    auth.restoreSession();
  },
});
