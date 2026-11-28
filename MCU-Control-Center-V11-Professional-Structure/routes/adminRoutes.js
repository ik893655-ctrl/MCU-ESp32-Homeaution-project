const bcrypt = require('bcryptjs');
const crypto = require('crypto');

function registerAdminRoutes(app, ctx) {
  const { db, auth, services } = ctx;
  const { getDb, rows, one, saveDb } = db;
  const { current, requireRole, allowedDevice } = auth;
  const { logActivity, seedRelays, setRelay } = services.device;

  app.get('/api/admin/summary', requireRole('admin'), (req, res) => {
    const account = current(req);

    const users = rows(
      `SELECT id,name,username,active,created_at
       FROM accounts
       WHERE role='user' AND admin_id=? AND active=1
       ORDER BY id DESC`,
      [account.id]
    );

    const devices = rows(
      `SELECT d.id,d.name,d.device_type,d.device_key,d.last_seen,d.active,d.ip_address,d.firmware,
        (SELECT COUNT(*) FROM device_users du JOIN accounts u ON u.id=du.user_id
         WHERE du.device_id=d.id AND u.active=1) user_count
       FROM devices d
       WHERE d.admin_id=? AND d.active=1
       ORDER BY d.id DESC`,
      [account.id]
    );

    const history = rows(
      `SELECT lh.id,u.name,u.username,lh.login_at,lh.logout_at,lh.ip_address
       FROM login_history lh
       JOIN accounts u ON u.id=lh.user_id
       WHERE u.admin_id=? AND u.role='user'
       ORDER BY lh.login_at DESC
       LIMIT 500`,
      [account.id]
    );

    const deviceUsers = rows(
      `SELECT du.device_id,du.user_id,u.name,u.username,d.name device_name
       FROM device_users du
       JOIN accounts u ON u.id=du.user_id
       JOIN devices d ON d.id=du.device_id
       WHERE d.admin_id=? AND d.active=1 AND u.active=1
       ORDER BY d.id,u.name`,
      [account.id]
    );

    const activity = rows(
      `SELECT al.*,a.name actor_name,a.username actor_username
       FROM activity_log al
       LEFT JOIN accounts a ON a.id=al.actor_id
       WHERE al.device_id IN (SELECT id FROM devices WHERE admin_id=?)
       ORDER BY al.id DESC
       LIMIT 300`,
      [account.id]
    );

    res.json({ users, devices, history, deviceUsers, activity });
  });

  app.post('/api/admin/users', requireRole('admin'), (req, res) => {
    const account = current(req);
    const { name, username, password } = req.body;

    if (!name || !username || !password) {
      return res.status(400).json({ error: 'Name, username and password required' });
    }

    const device = one(
      'SELECT * FROM devices WHERE admin_id=? AND active=1 ORDER BY id ASC LIMIT 1',
      [account.id]
    );

    if (!device) {
      return res.status(400).json({
        error: 'Create your ESP32/device first. Every User is automatically assigned to the Admin device.',
      });
    }

    try {
      getDb().run(
        'INSERT INTO accounts(name,username,password_hash,role,admin_id) VALUES(?,?,?,?,?)',
        [String(name).trim(), String(username).trim(), bcrypt.hashSync(String(password), 12), 'user', account.id]
      );

      const user = one('SELECT id FROM accounts WHERE username=?', [String(username).trim()]);
      getDb().run(
        'INSERT OR IGNORE INTO device_users(device_id,user_id) VALUES(?,?)',
        [device.id, user.id]
      );

      logActivity(account, 'CREATE_USER', device.id, null, `user ${user.username} auto-assigned`);
      saveDb();
      res.json({ ok: true, device_id: device.id });
    } catch (error) {
      res.status(400).json({ error: 'Username already exists' });
    }
  });

  app.delete('/api/admin/users/:id', requireRole('admin'), (req, res) => {
    const account = current(req);
    const id = Number(req.params.id);
    const user = one(
      "SELECT * FROM accounts WHERE id=? AND role='user' AND admin_id=?",
      [id, account.id]
    );

    if (!user) return res.status(404).json({ error: 'User not found' });

    getDb().run('UPDATE accounts SET active=0 WHERE id=?', [id]);
    getDb().run('DELETE FROM device_users WHERE user_id=?', [id]);
    logActivity(account, 'DELETE_USER', null, null, user.username);
    saveDb();
    res.json({ ok: true });
  });

  app.post('/api/admin/devices', requireRole('admin'), (req, res) => {
    const account = current(req);
    const name = String(req.body.name || '').trim();
    const type = String(req.body.device_type || 'ESP32');

    if (!name) return res.status(400).json({ error: 'Device name required' });

    if (one('SELECT id FROM devices WHERE admin_id=? AND active=1', [account.id])) {
      return res.status(400).json({
        error: 'You already have an active device. One Admin can control only one ESP32/device.',
      });
    }

    const key = crypto.randomBytes(24).toString('hex');
    getDb().run(
      'INSERT INTO devices(name,device_key,device_type,admin_id) VALUES(?,?,?,?)',
      [name, key, type, account.id]
    );

    const id = one('SELECT last_insert_rowid() id').id;
    seedRelays(id, 16);
    logActivity(account, 'CREATE_DEVICE', id, null, type);
    saveDb();

    res.json({ ok: true, device: { id, name, device_key: key } });
  });

  app.post('/api/admin/assign', requireRole('admin'), (req, res) => {
    const account = current(req);
    const user = one(
      'SELECT * FROM accounts WHERE id=? AND role=? AND active=1',
      [req.body.user_id, 'user']
    );
    const device = one(
      'SELECT * FROM devices WHERE admin_id=? AND active=1 ORDER BY id ASC LIMIT 1',
      [account.id]
    );

    if (!device || !user || user.admin_id !== account.id) {
      return res.status(400).json({ error: 'Invalid user or Admin device' });
    }

    getDb().run(
      'INSERT OR IGNORE INTO device_users(device_id,user_id) VALUES(?,?)',
      [device.id, user.id]
    );
    logActivity(account, 'ASSIGN_USER', device.id, null, `user ${user.username}`);
    saveDb();
    res.json({ ok: true });
  });

  app.post('/api/admin/device/:id/control', requireRole('admin'), (req, res) => {
    const device = allowedDevice(req, Number(req.params.id));
    const relay = Number(req.body.relay);
    const state = Number(req.body.state) ? 1 : 0;

    if (!device || relay < 1 || relay > 16) {
      return res.status(400).json({ error: 'Invalid device or load' });
    }

    setRelay(device.id, relay, state, current(req), false);
    saveDb();
    res.json({ ok: true, state });
  });
}

module.exports = registerAdminRoutes;
