const crypto = require('crypto');
const bcrypt = require('bcryptjs');

function registerMasterRoutes(app, ctx) {
  const { db, auth, services } = ctx;
  const { getDb, rows, one, saveDb } = db;
  const { current, requireRole, allowedDevice } = auth;
  const { logActivity, deviceFor, seedRelays, setRelay, deviceStatus } = services.device;

  app.get('/api/master/summary', requireRole('master'), (req, res) => {
    const admins = rows(`
      SELECT a.id,a.name,a.username,a.active,a.created_at,
        (SELECT COUNT(*) FROM accounts u WHERE u.admin_id=a.id AND u.role='user' AND u.active=1) user_count,
        (SELECT COUNT(*) FROM devices d WHERE d.admin_id=a.id) device_count
      FROM accounts a
      WHERE a.role='admin' AND a.active=1
      ORDER BY a.id DESC
    `);

    const users = rows(`
      SELECT u.id,u.name,u.username,u.active,u.created_at,
        a.name admin_name,a.username admin_username
      FROM accounts u
      LEFT JOIN accounts a ON a.id=u.admin_id
      WHERE u.role='user' AND u.active=1
      ORDER BY u.id DESC
    `);

    const devices = rows(`
      SELECT d.id,d.name,d.device_type,d.device_key,d.admin_id,d.last_seen,d.active,
        d.ip_address,d.firmware,a.name admin_name,
        (SELECT COUNT(*) FROM device_users du WHERE du.device_id=d.id) user_count
      FROM devices d
      JOIN accounts a ON a.id=d.admin_id
      ORDER BY d.id DESC
    `);

    const recent = rows(`
      SELECT lh.id,u.name,u.username,lh.role,lh.login_at,lh.logout_at,lh.ip_address,
        a.name admin_name
      FROM login_history lh
      JOIN accounts u ON u.id=lh.user_id
      LEFT JOIN accounts a ON a.id=u.admin_id
      ORDER BY lh.login_at DESC
      LIMIT 500
    `);

    res.json({ admins, users, devices, recent });
  });

  app.post('/api/master/admins', requireRole('master'), (req, res) => {
    const { name, username, password } = req.body;

    if (!name || !username || !password) {
      return res.status(400).json({ error: 'All fields required' });
    }

    try {
      getDb().run(
        'INSERT INTO accounts(name,username,password_hash,role) VALUES(?,?,?,?)',
        [String(name).trim(), String(username).trim(), bcrypt.hashSync(String(password), 12), 'admin']
      );
      logActivity(current(req), 'CREATE_ADMIN', null, null, String(username));
      saveDb();
      res.json({ ok: true });
    } catch (error) {
      res.status(400).json({ error: 'Username already exists' });
    }
  });

  app.post('/api/master/users', requireRole('master'), (req, res) => {
    const { name, username, password, admin_id } = req.body;

    if (!name || !username || !password || !admin_id) {
      return res.status(400).json({ error: 'Name, username, password and admin required' });
    }

    if (!one('SELECT id FROM accounts WHERE id=? AND role=? AND active=1', [admin_id, 'admin'])) {
      return res.status(400).json({ error: 'Invalid admin' });
    }

    const device = one(
      'SELECT * FROM devices WHERE admin_id=? AND active=1 ORDER BY id ASC LIMIT 1',
      [admin_id]
    );

    if (!device) {
      return res.status(400).json({ error: 'This Admin needs an active ESP32/device first.' });
    }

    try {
      getDb().run(
        'INSERT INTO accounts(name,username,password_hash,role,admin_id) VALUES(?,?,?,?,?)',
        [String(name).trim(), String(username).trim(), bcrypt.hashSync(String(password), 12), 'user', admin_id]
      );

      const user = one('SELECT id FROM accounts WHERE username=?', [String(username).trim()]);
      getDb().run(
        'INSERT OR IGNORE INTO device_users(device_id,user_id) VALUES(?,?)',
        [device.id, user.id]
      );

      logActivity(current(req), 'CREATE_USER', device.id, null, `user ${user.username} auto-assigned`);
      saveDb();
      res.json({ ok: true });
    } catch (error) {
      res.status(400).json({ error: 'Username already exists' });
    }
  });

  app.post('/api/master/devices', requireRole('master'), (req, res) => {
    const { name, admin_id, device_type } = req.body;

    if (!name || !admin_id) {
      return res.status(400).json({ error: 'Device name and admin required' });
    }

    if (!one('SELECT id FROM accounts WHERE id=? AND role=?', [admin_id, 'admin'])) {
      return res.status(400).json({ error: 'Invalid admin' });
    }

    if (one('SELECT id FROM devices WHERE admin_id=? AND active=1', [admin_id])) {
      return res.status(400).json({
        error: 'This Admin already has an ESP32/device. One Admin can control only one active device.',
      });
    }

    const key = crypto.randomBytes(24).toString('hex');
    const type = String(device_type || 'ESP32');

    getDb().run(
      'INSERT INTO devices(name,device_key,device_type,admin_id) VALUES(?,?,?,?)',
      [String(name).trim(), key, type, admin_id]
    );

    const id = one('SELECT last_insert_rowid() id').id;
    seedRelays(id, 16);
    logActivity(current(req), 'CREATE_DEVICE', id, null, type);
    saveDb();

    res.json({ ok: true, device: { id, name, device_key: key } });
  });

  app.post('/api/master/assign', requireRole('master'), (req, res) => {
    const device = allowedDevice(req, Number(req.body.device_id));
    const user = one('SELECT * FROM accounts WHERE id=? AND role=?', [req.body.user_id, 'user']);

    if (!device || !user || user.admin_id !== device.admin_id) {
      return res.status(400).json({ error: 'User must belong to the device admin' });
    }

    getDb().run(
      'INSERT OR IGNORE INTO device_users(device_id,user_id) VALUES(?,?)',
      [device.id, user.id]
    );
    logActivity(current(req), 'ASSIGN_USER', device.id, null, `user ${user.username}`);
    saveDb();
    res.json({ ok: true });
  });

  app.post('/api/master/device/:id/force', requireRole('master'), (req, res) => {
    const device = deviceFor(Number(req.params.id));
    const relay = Number(req.body.relay);
    const state = Number(req.body.state) ? 1 : 0;

    if (!device || relay < 1 || relay > 16) {
      return res.status(400).json({ error: 'Invalid device or load' });
    }

    setRelay(device.id, relay, state, current(req), true);
    saveDb();
    res.json({ ok: true, state });
  });

  app.get('/api/master/device/:id/monitor', requireRole('master'), (req, res) => {
    const device = deviceFor(Number(req.params.id));

    if (!device) {
      return res.status(404).json({ error: 'Device not found' });
    }

    const status = deviceStatus(device.id);
    const users = rows(
      `SELECT u.id,u.name,u.username
       FROM device_users du
       JOIN accounts u ON u.id=du.user_id
       WHERE du.device_id=?
       ORDER BY u.name`,
      [device.id]
    );

    res.json({ ...status, users });
  });

  app.delete('/api/master/admins/:id', requireRole('master'), (req, res) => {
    const id = Number(req.params.id);
    const admin = one("SELECT * FROM accounts WHERE id=? AND role='admin'", [id]);

    if (!admin) {
      return res.status(404).json({ error: 'Admin not found' });
    }

    getDb().run('UPDATE accounts SET active=0 WHERE id=?', [id]);
    getDb().run("UPDATE accounts SET active=0 WHERE admin_id=? AND role='user'", [id]);
    getDb().run('UPDATE devices SET active=0 WHERE admin_id=?', [id]);
    getDb().run(
      'DELETE FROM device_users WHERE device_id IN (SELECT id FROM devices WHERE admin_id=?)',
      [id]
    );

    logActivity(current(req), 'DELETE_ADMIN', null, null, admin.username);
    saveDb();
    res.json({ ok: true });
  });

  app.delete('/api/master/users/:id', requireRole('master'), (req, res) => {
    const id = Number(req.params.id);
    const user = one("SELECT * FROM accounts WHERE id=? AND role='user'", [id]);

    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    getDb().run('UPDATE accounts SET active=0 WHERE id=?', [id]);
    getDb().run('DELETE FROM device_users WHERE user_id=?', [id]);
    logActivity(current(req), 'DELETE_USER', null, null, user.username);
    saveDb();
    res.json({ ok: true });
  });
}

module.exports = registerMasterRoutes;
