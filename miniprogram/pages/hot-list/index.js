const { call } = require('../../utils/cloud');
const { formatPrice } = require('../../utils/format');

Page({
  data: { list: [], loading: true },
  onShow() { this.load(); },
  async load() {
    try {
      const data = await call('rank', { action: 'hotList' });
      const list = (data.list || []).map((d) => ({ ...d, priceText: formatPrice(d.price) }));
      this.setData({ list, loading: false });
    } catch (e) {
      this.setData({ loading: false });
      wx.showToast({ title: e.message || '加载失败', icon: 'none' });
    }
  },
  goDish(e) {
    wx.navigateTo({ url: `/pages/dish/index?dish_id=${e.currentTarget.dataset.id}` });
  },
});
