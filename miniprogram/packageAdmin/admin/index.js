const { call } = require('../../utils/cloud');
const auth = require('../../utils/auth');
const { formatTime } = require('../../utils/format');

Page({
  data: { tab: 'pending', pending: [], logs: [], loading: false },
  onShow() {
    if (!auth.requireLogin('/packageAdmin/admin/index')) return;
    const user = auth.getSession();
    if (user.role !== 'sys_admin') {
      wx.showToast({ title: '无后台审核权限', icon: 'none' });
      return;
    }
    if (this.data.tab === 'pending') this.loadPending();
    else this.loadLogs();
  },
  switchTab(e) {
    const tab = e.currentTarget.dataset.tab;
    this.setData({ tab }, () => tab === 'pending' ? this.loadPending() : this.loadLogs());
  },
  async loadPending() {
    this.setData({ loading: true });
    try {
      const data = await call('moderation', { action: 'listPending' });
      this.setData({ pending: data.list || [], loading: false });
    } catch (e) {
      this.setData({ loading: false });
      wx.showToast({ title: e.message || '加载失败', icon: 'none' });
    }
  },
  async loadLogs() {
    this.setData({ loading: true });
    try {
      const data = await call('moderation', { action: 'listAuditLog' });
      const logs = (data.list || []).map((l) => ({
        ...l,
        resultText: l.result === 'approved' ? '通过' : (l.result === 'rejected' ? '驳回' : '身份反查'),
        timeText: formatTime(l.created_at),
      }));
      this.setData({ logs, loading: false });
    } catch (e) {
      this.setData({ loading: false });
      wx.showToast({ title: e.message || '加载失败', icon: 'none' });
    }
  },
  async decide(reviewId, result, reason = '') {
    try {
      await call('moderation', { action: 'decide', review_id: reviewId, result, reason });
      wx.showToast({ title: result === 'approved' ? '已通过' : '已驳回', icon: 'success' });
      await this.loadPending();
    } catch (e) {
      wx.showToast({ title: e.message || '操作失败', icon: 'none' });
    }
  },
  onApprove(e) { this.decide(e.currentTarget.dataset.id, 'approved'); },
  onReject(e) {
    const reviewId = e.currentTarget.dataset.id;
    wx.showModal({
      title: '驳回评价',
      editable: true,
      placeholderText: '请输入驳回原因',
      success: (res) => {
        if (!res.confirm) return;
        this.decide(reviewId, 'rejected', res.content || '');
      },
    });
  },
  onReveal(e) {
    wx.showModal({
      title: '审计反查身份',
      content: '反查匿名评价身份将写入审计日志，是否继续？',
      success: async (res) => {
        if (!res.confirm) return;
        try {
          const data = await call('moderation', { action: 'revealIdentity', review_id: e.currentTarget.dataset.id });
          wx.showModal({ title: '身份信息（已留痕）', content: `用户ID：${data.user_id}\n昵称：${data.nickname || '未设置'}\nopenid后6位：${data.openid_tail}`, showCancel: false });
        } catch (err) {
          wx.showToast({ title: err.message || '反查失败', icon: 'none' });
        }
      },
    });
  },
});
