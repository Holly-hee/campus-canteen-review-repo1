const { call } = require('../../utils/cloud');
const auth = require('../../utils/auth');

Page({
  data: { list: [], loading: true },
  onShow() {
    if (!auth.requireLogin('/pages/my-reviews/index')) return;
    this.load();
  },
  async load() {
    try {
      const data = await call('review', { action: 'listMine' });
      this.setData({ list: data.list || [], loading: false });
    } catch (e) {
      this.setData({ loading: false });
      wx.showToast({ title: e.message || '加载失败', icon: 'none' });
    }
  },
  goDish(e) {
    wx.navigateTo({ url: `/pages/dish/index?dish_id=${e.currentTarget.dataset.id}` });
  },
  onDelete(e) {
    const review = e.detail.review;
    wx.showModal({
      title: '确认删除评价',
      content: '删除后将从详情页、榜单与统计中移除，是否继续？',
      success: async (res) => {
        if (!res.confirm) return;
        try {
          await call('review', { action: 'delete', review_id: review.review_id });
          wx.showToast({ title: '已删除', icon: 'success' });
          await this.load();
        } catch (err) {
          wx.showToast({ title: err.message || '删除失败', icon: 'none' });
        }
      },
    });
  },
});
