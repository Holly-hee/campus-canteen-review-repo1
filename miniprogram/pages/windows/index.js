const { call } = require('../../utils/cloud');
const { formatPrice } = require('../../utils/format');

Page({
  data: { windowInfo: {}, dishes: [], loading: true },
  onLoad(options) {
    this.windowId = options.window_id;
    this.setData({ windowInfo: { name: options.window_name || '窗口菜品' } });
    this.load(options.canteen_id);
  },
  async load(canteenId) {
    try {
      const [dRes, wRes, cRes] = await Promise.all([
        call('catalog', { action: 'getDishes', window_id: this.windowId }),
        call('catalog', { action: 'getWindows' }),
        call('catalog', { action: 'getCanteens' }),
      ]);
      const win = (wRes.list || []).find((w) => w.window_id === this.windowId) || {};
      const canteen = (cRes.list || []).find((c) => c.canteen_id === win.canteen_id);
      const dishes = (dRes.list || []).map((d) => ({
        ...d,
        priceText: formatPrice(d.price),
        firstChar: Array.from(d.name || '菜')[0],
        avg_score: d.avg_score === undefined ? null : d.avg_score,
      }));
      this.setData({ windowInfo: { ...win, canteenName: canteen ? canteen.name : '' }, dishes, loading: false });
      wx.setNavigationBarTitle({ title: win.name || '窗口菜品' });
    } catch (e) {
      this.setData({ loading: false });
      wx.showToast({ title: e.message || '加载失败', icon: 'none' });
    }
  },
  goDish(e) {
    wx.navigateTo({ url: `/pages/dish/index?dish_id=${e.currentTarget.dataset.id}` });
  },
});
