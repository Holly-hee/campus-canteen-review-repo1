class Command {
  constructor(op, value) { this.op = op; this.value = value; }
  eq(v) { return new Command('eq', v); }
  neq(v) { return new Command('neq', v); }
  in(v) { return new Command('in', v); }
  gte(v) { return new Command('gte', v); }
  lte(v) { return new Command('lte', v); }
  inc(v) { return new Command('inc', v); }
}

const _ = new Command();
const store = new Map();
let context = { OPENID: 'openid_student_1', APPID: 'mock', UNIONID: '' };
let idSeq = 0;

function col(name) {
  if (!store.has(name)) store.set(name, []);
  return store.get(name);
}

function matchValue(actual, expected) {
  if (expected instanceof Command) {
    switch (expected.op) {
      case 'eq': return expected.value === null ? (actual === null || actual === undefined) : actual === expected.value;
      case 'neq': return actual !== expected.value;
      case 'in': return expected.value.includes(actual);
      case 'gte': return actual !== undefined && actual >= expected.value;
      case 'lte': return actual !== undefined && actual <= expected.value;
      default: throw new Error(`未实现的运算符 ${expected.op}`);
    }
  }
  return expected === null ? (actual === null || actual === undefined) : actual === expected;
}

function clone(value) {
  if (value instanceof Date) return new Date(value.getTime());
  if (Array.isArray(value)) return value.map(clone);
  if (value && typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) out[k] = clone(v);
    return out;
  }
  return value;
}

function matchDoc(doc, where) {
  return Object.entries(where || {}).every(([k, v]) => matchValue(doc[k], v));
}

function applyUpdate(doc, data) {
  for (const [k, v] of Object.entries(data)) {
    if (v instanceof Command && v.op === 'inc') doc[k] = Number(doc[k] || 0) + v.value;
    else doc[k] = v;
  }
}

function makeQuery(name, where = {}) {
  let order = null;
  let skipN = 0;
  let limitN = 100;
  const q = {
    where(next) { return makeQuery(name, { ...where, ...next }); },
    orderBy(field, dir = 'asc') { order = { field, dir }; return q; },
    skip(n) { skipN = n; return q; },
    limit(n) { limitN = n; return q; },
    async get() {
      let rows = col(name).filter((d) => matchDoc(d, where)).map((d) => clone(d));
      if (order) rows.sort((a, b) => {
        const av = a[order.field], bv = b[order.field];
        if (av === bv) return 0;
        if (av === undefined || av === null) return 1;
        if (bv === undefined || bv === null) return -1;
        return order.dir === 'desc' ? (bv - av) : (av - bv);
      });
      return { data: rows.slice(skipN, skipN + limitN) };
    },
    async count() {
      return { total: col(name).filter((d) => matchDoc(d, where)).length };
    },
    async update({ data }) {
      const rows = col(name).filter((d) => matchDoc(d, where));
      rows.forEach((r) => applyUpdate(r, data));
      return { stats: { updated: rows.length } };
    },
    async remove() {
      const rows = col(name).filter((d) => matchDoc(d, where));
      for (const r of rows) {
        const list = col(name);
        list.splice(list.indexOf(r), 1);
      }
      return { stats: { removed: rows.length } };
    },
  };
  return q;
}

const db = {
  command: _,
  async createCollection(name) {
    if (store.has(name)) throw new Error('collection already exists');
    store.set(name, []);
    return { errorCode: 0 };
  },
  collection(name) {
    return {
      ...makeQuery(name),
      where(w) { return makeQuery(name, w); },
      async add({ data }) {
        const doc = clone(data);
        if (!doc._id) doc._id = `mock_${++idSeq}`;
        col(name).push(doc);
        return { _id: doc._id };
      },
      doc(id) {
        return {
          async set({ data }) {
            const list = col(name);
            const idx = list.findIndex((d) => d._id === id || d.doc_id === id);
            const doc = clone(data);
            if (idx >= 0) list[idx] = doc;
            else list.push(doc);
            return { stats: { updated: idx >= 0 ? 1 : 0 } };
          },
          async remove() {
            const list = col(name);
            const idx = list.findIndex((d) => d._id === id || d.doc_id === id);
            if (idx >= 0) list.splice(idx, 1);
            return { stats: { removed: idx >= 0 ? 1 : 0 } };
          },
        };
      },
    };
  },
};

const cloud = {
  DYNAMIC_CURRENT_ENV: 'mock-env',
  init() {},
  database() { return db; },
  getWXContext() { return context; },
  async uploadFile({ cloudPath }) {
    return { fileID: `cloud://mock-env/${cloudPath}` };
  },
  async callFunction({ name, data }) {
    const fn = require(`../cloudfunctions/${name}/index.js`);
    return { result: await fn.main(data || {}) };
  },
};

module.exports = {
  cloud, db, _,
  store,
  setOpenid(openid) { context = { ...context, OPENID: openid }; },
  reset() { store.clear(); idSeq = 0; },
};
