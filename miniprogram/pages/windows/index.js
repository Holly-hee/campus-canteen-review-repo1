const { call } = require('../../utils/cloud');
const { formatPrice } = require('../../utils/format');

const SORT_OPTIONS = [
  { key: 'default', label: '默认排序' },
  { key: 'score', label: '评分最高' },
  { key: 'priceAsc', label: '价格从低到高' },
  { key: 'priceDesc', label: '价格从高到低' },
];
const PRICE_OPTIONS = [
  { key: 'all', label: '全部价格' },
  { key: 'low', label: '10元以下' },
  { key: 'mid', label: '10–15元' },
  { key: 'high', label: '15元以上' },
];

function applyFilter(all, sortBy, priceRange) {
  let list = all.slice();
  if (priceRange === 'low') list = list.filter((d) => Number(d.price) < 10);
  else if (priceRange === 'mid') list = list.filter((d) => Number(d.price) >= 10 && Number(d.price) <= 15);
  else if (priceRange === 'high') list = list.filter((d) => Number(d.price) > 15);
  if (sortBy === 'score') {
    list.sort((a, b) => {
      const as = a.avg_score === null ? -1 : a.avg_score;
      const bs = b.avg_score === null ? -1 : b.avg_score;
      if (bs !== as) return bs - as;
      return (b.review_count || 0) - (a.review_count || 0);
    });
  } else if (sortBy === 'priceAsc') list.sort((a, b) => Number(a.price) - Number(b.price));
  else if (sortBy === 'priceDesc') list.sort((a, b) => Number(b.price) - Number(a.price));
  return list;
}

Page({
  data: {
    windowInfo: {}, allDishes: [], dishes: [], loading: true,
    sortOptions: SORT_OPTIONS, priceOptions: PRICE_OPTIONS,
    sortBy: 'default', priceRange: 'all',
  },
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
      const allDishes = (dRes.list || []).map((d) => ({
        ...d,
        priceText: formatPrice(d.price),
        firstChar: Array.from(d.name || '菜')[0],
        avg_score: d.avg_score === undefined ? null : d.avg_score,
      }));
      this.setData({
        windowInfo: { ...win, canteenName: canteen ? canteen.name : '' },
        allDishes,
        dishes: applyFilter(allDishes, this.data.sortBy, this.data.priceRange),
        loading: false,
      });
      wx.setNavigationBarTitle({ title: win.name || '窗口菜品' });
    } catch (e) {
      this.setData({ loading: false });
      wx.showToast({ title: e.message || '加载失败', icon: 'none' });
    }
  },
  setSort(e) {
    const sortBy = e.currentTarget.dataset.key;
    this.setData({ sortBy, dishes: applyFilter(this.data.allDishes, sortBy, this.data.priceRange) });
  },
  setPrice(e) {
    const priceRange = e.currentTarget.dataset.key;
    this.setData({ priceRange, dishes: applyFilter(this.data.allDishes, this.data.sortBy, priceRange) });
  },
  goDish(e) {
    wx.navigateTo({ url: `/pages/dish/index?dish_id=${e.currentTarget.dataset.id}` });
  },
});
