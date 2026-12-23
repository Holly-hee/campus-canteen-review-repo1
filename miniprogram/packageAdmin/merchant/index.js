const { call } = require('../../utils/cloud');
const auth = require('../../utils/auth');

Page({
  data: {
    tab: 'dishes',
    name: '', price: '', images: [], formError: '', submitting: false,
    reviews: [], onlyBad: false, loading: false,
  },
  onShow() {
    if (!auth.requireLogin('/packageAdmin/merchant/index')) return;
    const user = auth.getSession();
    if (user.role === 'sys_admin') {
      wx.redirectTo({ url: '/packageAdmin/admin/index' });
      return;
    }
    if (this.data.tab === 'reviews') this.loadReviews();
  },
  switchTab(e) {
    const tab = e.currentTarget.dataset.tab;
    this.setData({ tab }, () => { if (tab === 'reviews') this.loadReviews(); });
  },
  onName(e) { this.setData({ name: e.detail.value, formError: '' }); },
  onPrice(e) { this.setData({ price: e.detail.value, formError: '' }); },
  chooseImages() {
    const remain = 3 - this.data.images.length;
    wx.chooseMedia({
      count: remain,
      mediaType: ['image'],
      sourceType: ['album', 'camera'],
      success: async (res) => {
        const picked = [];
        let error = '';
        for (const f of res.tempFiles || []) {
          const ext = String(f.tempFilePath || '').split('.').pop().toLowerCase();
          const format = ext === 'jpeg' ? 'jpg' : ext;
          if (!['jpg', 'png'].includes(format) || Number(f.size || 0) > 5 * 1024 * 1024) {
            error = '支持jpg/png、单张≤5MB、最多3张';
            continue;
          }
          try {
            const up = await wx.cloud.uploadFile({
              cloudPath: `dishes/${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${format}`,
              filePath: f.tempFilePath,
            });
            picked.push({ file_id: up.fileID, path: f.tempFilePath, format, size: f.size || 0 });
          } catch (e) { error = '图片上传失败，请重试'; }
        }
        this.setData({ images: this.data.images.concat(picked), formError: error || (picked.length < (res.tempFiles || []).length ? '支持jpg/png、单张≤5MB、最多3张' : '') });
      },
    });
  },
  async submitDish() {
    const { name, price, images } = this.data;
    if (!name.trim()) { this.setData({ formError: '请填写菜品名称' }); return; }
    if (!Number(price) || Number(price) <= 0) { this.setData({ formError: '价格必须大于0' }); return; }
    if (!images.length) { this.setData({ formError: '请上传至少一张菜品图片' }); return; }
    this.setData({ submitting: true, formError: '' });
    try {
      await call('merchant', {
        action: 'addDish',
        name: name.trim(),
        price: Number(price).toFixed(2),
        images,
      });
      wx.showToast({ title: '已上架并刷新搜索', icon: 'success' });
      this.setData({ name: '', price: '', images: [] });
    } catch (e) {
      this.setData({ formError: e.message || '上架失败' });
    } finally {
      this.setData({ submitting: false });
    }
  },
  setFilter(e) {
    this.setData({ onlyBad: e.currentTarget.dataset.bad === 'true' }, () => this.loadReviews());
  },
  async loadReviews() {
    this.setData({ loading: true });
    try {
      const data = await call('merchant', {
        action: 'getWindowReviews',
        onlyBad: this.data.onlyBad,
      });
      this.setData({ reviews: data.list || [], loading: false });
    } catch (e) {
      this.setData({ loading: false });
      wx.showToast({ title: e.message || '加载失败', icon: 'none' });
    }
  },
  async replyAction(payload) {
    try {
      await call('merchant', { action: 'reply', ...payload });
      await this.loadReviews();
      wx.showToast({ title: '已保存', icon: 'success' });
    } catch (e) {
      wx.showToast({ title: e.message || '操作失败', icon: 'none' });
    }
  },
  onReplyAdd(e) {
    wx.showModal({
      title: '回复评价',
      editable: true,
      placeholderText: '输入回复内容（≤300字）',
      success: (res) => {
        if (!res.confirm || !res.content) return;
        this.replyAction({ review_id: e.detail.review.review_id, op: 'add', content: res.content });
      },
    });
  },
  onReplyEdit(e) {
    wx.showModal({
      title: '编辑回复',
      editable: true,
      content: e.detail.content,
      success: (res) => {
        if (!res.confirm || !res.content) return;
        this.replyAction({ review_id: e.detail.review.review_id, reply_id: e.detail.reply_id, op: 'edit', content: res.content });
      },
    });
  },
  onReplyDelete(e) {
    wx.showModal({
      title: '删除回复',
      content: '确认删除该条回复？',
      success: (res) => {
        if (!res.confirm) return;
        this.replyAction({ review_id: e.detail.review.review_id, reply_id: e.detail.reply_id, op: 'delete' });
      },
    });
  },
  goDish(e) { wx.navigateTo({ url: `/pages/dish/index?dish_id=${e.currentTarget.dataset.id}` }); },
});
