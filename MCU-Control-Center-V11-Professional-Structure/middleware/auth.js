function createAuthMiddleware(db) {
  const { one } = db;

  function current(req) {
    return req.session.account;
  }

  function requireRole(...roles) {
    return (req, res, next) => {
      if (!current(req) || !roles.includes(current(req).role)) {
        return res.status(403).json({ error: 'Access denied' });
      }
      next();
    };
  }

  function requireAuth(req, res, next) {
    if (!current(req)) {
      return res.status(401).json({ error: 'Login required' });
    }
    next();
  }

  function ip(req) {
    return (req.headers['x-forwarded-for'] || req.socket.remoteAddress || '')
      .split(',')[0]
      .trim();
  }

  function allowedDevice(req, id) {
    const account = current(req);
    const device = one('SELECT * FROM devices WHERE id=?', [id]);

    if (!device) return null;
    if (account.role === 'master') return device;
    if (account.role === 'admin' && device.admin_id === account.id) return device;

    if (account.role === 'user' && one(
      'SELECT 1 FROM device_users WHERE device_id=? AND user_id=?',
      [id, account.id]
    )) {
      return device;
    }

    return null;
  }

  return { current, requireRole, requireAuth, ip, allowedDevice };
}

module.exports = createAuthMiddleware;
