const { formatTime } = require('../../utils/format');

const STATUS = {
  pending: '待审核 · 仅自己可见',
  rejected: '未通过',
  approved: '',
};

Component({
  properties: {
    review: { type: Object, value: null },
    liked: { type: Boolean, value: false },
    showDelete: { type: Boolean, value: false },
    showReplyInput: { type: Boolean, value: false },
    showReplyActions: { type: Boolean, value: false },
  },
  observers: {
    'review': function (review) {
      if (!review) return;
      const displayName = review.is_anonymous ? '匿名用户' : (review.nickname || '同学');
      const replies = (review.replies || []).map((r) => ({ ...r, timeText: formatTime(r.updated_at || r.created_at) }));
      this.setData({
        avatarChar: review.is_anonymous ? '匿' : displayName.charAt(0),
        displayName,
        timeText: formatTime(review.created_at),
        statusText: STATUS[review.status] || '',
        statusClass: review.status || '',
        replyList: replies,
      });
    },
  },
  data: { avatarChar: '同', displayName: '', timeText: '', statusText: '', statusClass: '', replyList: [] },
  methods: {
    onLike() { this.triggerEvent('like', { review: this.properties.review }); },
    onDelete() { this.triggerEvent('delete', { review: this.properties.review }); },
    onReplyAdd() { this.triggerEvent('replyadd', { review: this.properties.review }); },
    onReplyEdit(e) {
      this.triggerEvent('replyedit', {
        review: this.properties.review,
        reply_id: e.currentTarget.dataset.id,
        content: e.currentTarget.dataset.content,
      });
    },
    onReplyDelete(e) {
      this.triggerEvent('replydelete', {
        review: this.properties.review,
        reply_id: e.currentTarget.dataset.id,
      });
    },
    previewImage(e) {
      const urls = this.properties.review.image_file_ids || [];
      wx.previewImage({ current: e.currentTarget.dataset.src, urls });
    },
  },
});
