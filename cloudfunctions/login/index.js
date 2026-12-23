const { cloud, db, ok, fail, CODE } = require('./common');

exports.main = async (event = {}) => {
  const { OPENID } = cloud.getWXContext();
  if (!OPENID) return fail(CODE.UNAUTHORIZED, '无法获取微信身份');
  const res = await db.collection('user').where({ openid: OPENID }).limit(1).get();
  let user = res.data[0];
  if (!user) {
    user = {
      user_id: `u_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      openid: OPENID,
      role: 'student',
      window_id: null,
      nickname: event.nickname || '同学',
      avatar: event.avatar || '',
      created_at: new Date(),
    };
    await db.collection('user').add({ data: user });
  } else if (event.nickname && !user.nickname) {
    await db.collection('user').where({ user_id: user.user_id }).update({
      data: { nickname: event.nickname, avatar: event.avatar || '' },
    });
    user.nickname = event.nickname;
    user.avatar = event.avatar || '';
  }
  return ok({
    user_id: user.user_id,
    role: user.role,
    window_id: user.window_id || null,
    nickname: user.nickname || '同学',
    avatar: user.avatar || '',
  });
};
