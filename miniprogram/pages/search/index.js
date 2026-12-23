const { call } = require('../../utils/cloud');

Page({
  data: { keyword: '', list: [], searched: false },
  onInput(e) { this.setData({ keyword: e.detail.value }); },
  async doSearch() {
    const keyword = this.data.keyword.trim();
    if (!keyword) {
      wx.showToast({ title: '请输入关键字', icon: 'none' });
      return;
    }
    try {
      const data = await call('search', { action: 'query', keyword });
      this.setData({ list: data.list || [], searched: true });
    } catch (e) {
      wx.showToast({ title: e.message || '搜索失败', icon: 'none' });
    }
  },
  openResult(e) {
    const { type, id, wid, cid } = e.currentTarget.dataset;
    if (type === 'dish') wx.navigateTo({ url: `/pages/dish/index?dish_id=${id}` });
    else wx.navigateTo({ url: `/pages/windows/index?window_id=${id}&canteen_id=${cid || ''}` });
  },
});
