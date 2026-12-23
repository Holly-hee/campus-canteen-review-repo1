const { call } = require('../../utils/cloud');
const auth = require('../../utils/auth');
const { formatPrice } = require('../../utils/format');

Page({
  data: {
    dish: {},
    priceText: '0.00',
    scoreText: '暂无评分',
    windowName: '',
    canteenName: '',
    reviews: [],
    likedMap: {},
    loading: true,
  },
  onLoad(options) {
    this.dishId = options.dish_id;
    this.loadAll();
  },
  onShow() {
    if (this.dishId && !this.data.loading) this.loadReviews();
  },
  async loadAll() {
    this.setData({ loading: true });
    try {
      const [dRes, wRes, cRes] = await Promise.all([
        call('catalog', { action: 'getDish', dish_id: this.dishId }),
        call('catalog', { action: 'getWindows' }),
        call('catalog', { action: 'getCanteens' }),
      ]);
      const dish = dRes.dish;
      const win = dRes.window || (wRes.list || []).find((w) => w.window_id === dish.window_id) || {};
      const canteen = (cRes.list || []).find((c) => c.canteen_id === win.canteen_id);
      this.setData({
        dish,
        priceText: formatPrice(dish.price),
        scoreText: dish.avg_score === null || dish.avg_score === undefined ? '暂无评分' : `★ ${dish.avg_score}`,
        windowName: win.name || '',
        canteenName: canteen ? canteen.name : '',
      });
      wx.setNavigationBarTitle({ title: dish.name });
      await this.loadReviews();
    } catch (e) {
      this.setData({ loading: false });
      wx.showToast({ title: e.message || '加载失败', icon: 'none' });
    }
  },
  async loadReviews() {
    try {
      const data = await call('review', { action: 'listByDish', dish_id: this.dishId });
      const likedMap = {};
      const reviews = (data.list || []).map((r) => {
        likedMap[r.review_id] = !!r.liked;
        return r;
      });
      this.setData({
        likedMap,
        reviews,
        'dish.avg_score': data.stat.avg_score,
        'dish.review_count': data.stat.review_count,
        scoreText: data.stat.avg_score === null ? '暂无评分' : `★ ${data.stat.avg_score}`,
        loading: false,
      });
    } catch (e) {
      this.setData({ loading: false });
      wx.showToast({ title: e.message || '加载失败', icon: 'none' });
    }
  },
  goPublish() {
    if (!auth.requireLogin(`/pages/publish/index?dish_id=${this.dishId}`)) return;
    wx.navigateTo({ url: `/pages/publish/index?dish_id=${this.dishId}` });
  },
  async onLike(e) {
    const review = e.detail.review;
    if (!auth.requireLogin(`/pages/dish/index?dish_id=${this.dishId}`)) return;
    try {
      const res = await call('interaction', { action: 'toggleLike', review_id: review.review_id });
      const likedMap = { ...this.data.likedMap, [review.review_id]: res.liked };
      const reviews = this.data.reviews.map((r) =>
        r.review_id === review.review_id ? { ...r, liked: res.liked, like_count: res.like_count } : r
      );
      this.setData({ likedMap, reviews });
    } catch (err) {
      wx.showToast({ title: err.message || '网络异常，点赞未生效', icon: 'none' });
    }
  },
  onDelete(e) {
    const review = e.detail.review;
    wx.showModal({
      title: '确认删除',
      content: '删除后该评价将从详情页、榜单与统计中移除，是否继续？',
      success: async (res) => {
        if (!res.confirm) return;
        try {
          await call('review', { action: 'delete', review_id: review.review_id });
          wx.showToast({ title: '已删除', icon: 'success' });
          await this.loadReviews();
        } catch (err) {
          wx.showToast({ title: err.message || '删除失败', icon: 'none' });
        }
      },
    });
  },
});
