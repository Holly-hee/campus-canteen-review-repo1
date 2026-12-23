const auth = require('../../utils/auth');

const ROLE_TEXT = { student: '学生用户', window_admin: '窗口管理员', sys_admin: '后台管理员' };

Page({
  data: { user: null, roleText: '', avatarChar: '同', loading: false, redirect: '' },
  onLoad(options) {
    this.setData({ redirect: options.redirect ? decodeURIComponent(options.redirect) : '' });
  },
  onShow() {
    const user = auth.getSession();
    this.applyUser(user);
  },
  applyUser(user) {
    this.setData({
      user,
      roleText: user ? (ROLE_TEXT[user.role] || '学生用户') : '',
      avatarChar: user && user.nickname ? Array.from(user.nickname)[0] : '同',
    });
  },
  async doLogin() {
    this.setData({ loading: true });
    try {
      const user = await auth.login();
      this.applyUser(user);
      wx.showToast({ title: '登录成功', icon: 'success' });
      if (this.data.redirect) {
        setTimeout(() => wx.redirectTo({ url: this.data.redirect, fail: () => wx.switchTab({ url: '/pages/index/index' }) }), 600);
      }
    } catch (e) {
      wx.showToast({ title: e.message || '登录失败，请检查网络', icon: 'none' });
    } finally {
      this.setData({ loading: false });
    }
  },
  doLogout() {
    wx.showModal({
      title: '退出登录',
      content: '退出后需重新登录才能发布评价、点赞或删除，是否继续？',
      success: (res) => {
        if (!res.confirm) return;
        auth.logout();
        this.applyUser(null);
        wx.showToast({ title: '已退出登录', icon: 'success' });
      },
    });
  },
  goMine() { wx.switchTab({ url: '/pages/my-reviews/index' }); },
  goMerchant() { wx.navigateTo({ url: '/packageAdmin/merchant/index' }); },
  goAdmin() { wx.navigateTo({ url: '/packageAdmin/admin/index' }); },
});
