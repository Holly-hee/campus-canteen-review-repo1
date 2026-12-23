const { call, networkAvailable } = require('../../utils/cloud');
const auth = require('../../utils/auth');
const draft = require('../../utils/draft');
const { countChars, idempotencyKey } = require('../../utils/format');

const SCORE_DESC = ['', '很差', '较差', '一般', '不错', '很推荐'];

Page({
  data: {
    dishId: '',
    dishName: '',
    score: 0,
    stars: [1, 2, 3, 4, 5],
    scoreDesc: '',
    content: '',
    charCount: 0,
    contentError: '',
    contentFocus: false,
    images: [],
    imageError: '',
    is_anonymous: false,
    submitting: false,
    submitError: '',
    draftNotice: '',
  },
  onLoad(options) {
    this.dishId = options.dish_id || '';
    this.setData({ dishId: this.dishId, dishName: options.dish_name || '' });
    this.restoreDraft();
  },
  restoreDraft() {
    const saved = draft.getDraft(this.dishId);
    if (!saved) return;
    this.setData({
      score: saved.score || 0,
      scoreDesc: SCORE_DESC[saved.score || 0],
      content: saved.content || '',
      charCount: countChars(saved.content || ''),
      images: saved.images || [],
      is_anonymous: !!saved.is_anonymous,
      draftNotice: '已恢复本地草稿，恢复网络后可手动提交',
    });
  },
  persistDraft() {
    draft.saveDraft(this.dishId, {
      score: this.data.score,
      content: this.data.content,
      images: this.data.images.map(({ path, format, size }) => ({ path, format, size })),
      is_anonymous: this.data.is_anonymous,
    });
  },
  onStar(e) {
    const score = Number(e.currentTarget.dataset.score);
    this.setData({ score, scoreDesc: SCORE_DESC[score], submitError: '' }, () => this.persistDraft());
  },
  onInput(e) {
    const content = e.detail.value;
    const charCount = countChars(content);
    this.setData({
      content,
      charCount,
      contentError: charCount > 300 ? '300/300：评价内容不能超过300字' : '',
      submitError: '',
    }, () => this.persistDraft());
  },
  onBlur() { this.persistDraft(); },
  chooseImages() {
    const remain = 3 - this.data.images.length;
    if (remain <= 0) {
      this.setData({ imageError: '支持jpg/png、单张≤5MB、最多3张' });
      return;
    }
    wx.chooseMedia({
      count: remain,
      mediaType: ['image'],
      sourceType: ['album', 'camera'],
      success: (res) => {
        const picked = [];
        let error = '';
        for (const f of res.tempFiles || []) {
          const ext = String(f.tempFilePath || '').split('.').pop().toLowerCase();
          const format = ext === 'jpeg' ? 'jpg' : ext;
          if (!['jpg', 'png'].includes(format)) { error = '支持jpg/png、单张≤5MB、最多3张'; continue; }
          if (Number(f.size || 0) > 5 * 1024 * 1024) { error = '支持jpg/png、单张≤5MB、最多3张'; continue; }
          picked.push({
            path: f.tempFilePath,
            format,
            size: f.size || 0,
            base64: wx.getFileSystemManager().readFileSync(f.tempFilePath, 'base64'),
          });
        }
        const images = this.data.images.concat(picked).slice(0, 3);
        this.setData({ images, imageError: error || (picked.length < (res.tempFiles || []).length ? '支持jpg/png、单张≤5MB、最多3张' : '') },
          () => this.persistDraft());
      },
    });
  },
  removeImage(e) {
    const index = Number(e.currentTarget.dataset.index);
    const images = this.data.images.filter((_, i) => i !== index);
    this.setData({ images, imageError: '' }, () => this.persistDraft());
  },
  onAnonymous(e) {
    this.setData({ is_anonymous: e.detail.value }, () => this.persistDraft());
  },
  async onSubmit() {
    if (!auth.isLoggedIn()) { auth.requireLogin(); return; }
    const { score, content, images, is_anonymous, charCount } = this.data;
    if (!score) { this.setData({ submitError: '请先选择1–5星评分' }); return; }
    if (!content.trim()) {
      this.setData({ contentError: '请填写评价内容', contentFocus: true });
      return;
    }
    if (charCount > 300) {
      this.setData({ contentError: '300/300：评价内容不能超过300字', contentFocus: true });
      return;
    }
    if (images.length > 3) {
      this.setData({ imageError: '支持jpg/png、单张≤5MB、最多3张' });
      return;
    }
    if (!(await networkAvailable())) {
      this.persistDraft();
      this.setData({ submitError: '网络异常，草稿已保存在本地，恢复网络后请手动提交' });
      return;
    }
    let uploadImages = [];
    try {
      uploadImages = images.map((img) => ({
        format: img.format,
        size: img.size,
        base64: img.base64 || wx.getFileSystemManager().readFileSync(img.path, 'base64'),
      }));
    } catch (e) {
      this.setData({ imageError: '图片临时文件已过期，请重新选择图片' });
      return;
    }
    this.setData({ submitting: true, submitError: '' });
    try {
      const res = await call('review', {
        action: 'submit',
        dish_id: this.dishId,
        score,
        content,
        images: uploadImages,
        is_anonymous,
        idempotency_key: idempotencyKey(this.dishId, score, content),
      });
      draft.clearDraft(this.dishId);
      wx.showToast({ title: '提交成功，等待审核', icon: 'success' });
      setTimeout(() => {
        wx.navigateBack({
          delta: 1,
          fail: () => wx.redirectTo({ url: `/pages/dish/index?dish_id=${this.dishId}` }),
        });
      }, 800);
    } catch (err) {
      const patch = { submitting: false, submitError: err.message || '提交失败' };
      if (err.isNetworkError) {
        this.persistDraft();
        patch.submitError = '网络异常，草稿已保存在本地，恢复网络后请手动提交';
      }
      if (err.field === 'content') {
        patch.contentError = err.message;
        patch.contentFocus = true;
      }
      if (err.field === 'images') patch.imageError = err.message;
      this.setData(patch);
    }
  },
});
