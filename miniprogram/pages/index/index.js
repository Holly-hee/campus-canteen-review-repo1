const { call } = require('../../utils/cloud');
const auth = require('../../utils/auth');

Page({
  data: {
    canteens: [],
    windows: [],
    activeCanteenId: '',
    loading: true,
    workbenchLabel: '工作台',
  },
  onShow() {
    this.refresh();
  },
  async refresh() {
    try {
      const user = auth.getSession();
      const label = user && user.role === 'sys_admin' ? '审核台'
        : (user && user.role === 'window_admin' ? '工作台' : '工作台');
      const data = await call('catalog', { action: 'getCanteens' });
      const canteens = data.list || [];
      const activeCanteenId = this.data.activeCanteenId || (canteens[0] ? canteens[0].canteen_id : '');
      this.setData({ canteens, activeCanteenId, workbenchLabel: label }, () => this.loadWindows(activeCanteenId));
    } catch (e) {
      this.setData({ loading: false });
      wx.showToast({ title: e.message || '加载失败', icon: 'none' });
    }
  },
  async loadWindows(canteenId) {
    this.setData({ loading: true });
    try {
      const [wRes, cRes] = await Promise.all([
        call('catalog', { action: 'getWindows', canteen_id: canteenId }),
        call('catalog', { action: 'getCanteens' }),
      ]);
      const canteenMap = {};
      for (const c of cRes.list || []) canteenMap[c.canteen_id] = c.name;
      const windows = (wRes.list || []).map((w) => ({ ...w, canteenName: canteenMap[w.canteen_id] || '' }));
      this.setData({ windows, loading: false });
    } catch (e) {
      this.setData({ loading: false });
      wx.showToast({ title: e.message || '加载失败', icon: 'none' });
    }
  },
  selectCanteen(e) {
    const id = e.currentTarget.dataset.id;
    if (id === this.data.activeCanteenId) return;
    this.setData({ activeCanteenId: id }, () => this.loadWindows(id));
  },
  goWindow(e) {
    const { id, canteen } = e.currentTarget.dataset;
    wx.navigateTo({ url: `/pages/windows/index?window_id=${id}&canteen_id=${canteen}` });
  },
  goSearch() { wx.navigateTo({ url: '/pages/search/index' }); },
  goHot() { wx.switchTab({ url: '/pages/hot-list/index' }); },
  goMine() {
    if (auth.requireLogin('/pages/my-reviews/index')) wx.switchTab({ url: '/pages/my-reviews/index' });
  },
  goWorkbench() {
    const user = auth.getSession();
    if (!auth.requireLogin('/packageAdmin/merchant/index')) return;
    if (user.role === 'sys_admin') wx.navigateTo({ url: '/packageAdmin/admin/index' });
    else if (user.role === 'window_admin') wx.navigateTo({ url: '/packageAdmin/merchant/index' });
    else wx.showToast({ title: '当前为学生账号，无工作台权限', icon: 'none' });
  },
});
