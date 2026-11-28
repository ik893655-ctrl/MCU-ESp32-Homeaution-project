function registerDeviceRoutes(app, ctx) {
  const { db, auth, services } = ctx;
  const { getDb, rows, one, saveDb, now } = db;
  const { current, requireRole, requireAuth, allowedDevice } = auth;
  const { deviceStatus, setRelay, logActivity } = services.device;

  // Shared device control: user/admin/master can view; permissions are enforced by allowedDevice.
  app.get('/api/devices', requireAuth, (req, res) => {
    const account = current(req);
    let devices = [];

    if (account.role === 'master') {
      devices = rows(`
        SELECT d.*,a.name admin_name,
          (SELECT COUNT(*) FROM device_users du WHERE du.device_id=d.id) user_count
        FROM devices d
        JOIN accounts a ON a.id=d.admin_id
      `);
    } else if (account.role === 'admin') {
      devices = rows(
        `SELECT d.*,
          (SELECT COUNT(*) FROM device_users du WHERE du.device_id=d.id) user_count
         FROM devices d
         WHERE d.admin_id=?`,
        [account.id]
      );
    } else {
      devices = rows(
        `SELECT d.*
         FROM devices d
         JOIN device_users du ON du.device_id=d.id
         WHERE du.user_id=?`,
        [account.id]
      );
    }

    res.json({ devices });
  });

  app.get('/api/devices/:id/status', requireAuth, (req, res) => {
    const device = allowedDevice(req, Number(req.params.id));
    if (!device) return res.status(403).json({ error: 'No access' });

    services.device.seedRelays(device.id, 16);
    res.json(deviceStatus(device.id));
  });

  app.get('/api/devices/:id/activity', requireAuth, (req, res) => {
    const device = allowedDevice(req, Number(req.params.id));
    if (!device) return res.status(403).json({ error: 'No access' });

    const activity = rows(
      `SELECT al.id,al.action,al.relay_no,al.details,al.created_at,
        a.name actor_name,a.username actor_username,a.role actor_role
       FROM activity_log al
       LEFT JOIN accounts a ON a.id=al.actor_id
       WHERE al.device_id=?
       ORDER BY al.id DESC
       LIMIT 300`,
      [device.id]
    );

    res.json({ activity });
  });

  app.post('/api/devices/:id/relay', requireAuth, (req, res) => {
    const device = allowedDevice(req, Number(req.params.id));
    if (!device) return res.status(403).json({ error: 'No access' });

    const relay = Number(req.body.relay);
    const state = Number(req.body.state) ? 1 : 0;

    if (relay < 1 || relay > 16) {
      return res.status(400).json({ error: 'Load must be 1-16' });
    }

    setRelay(device.id, relay, state, current(req), false);
    saveDb();
    res.json({ ok: true, state });
  });

  app.post('/api/devices/:id/schedule', requireAuth, (req, res) => {
    const device = allowedDevice(req, Number(req.params.id));
    if (!device) return res.status(403).json({ error: 'No access' });

    const relay = Number(req.body.relay);
    const on = Number(req.body.on_minutes);
    const off = Number(req.body.off_minutes);

    if (
      relay < 1 || relay > 16 ||
      on < 0 || off < 0 ||
      on > 1440 || off > 1440 ||
      (on === 0 && off === 0)
    ) {
      return res.status(400).json({
        error: 'Set ON/OFF minutes; at least one must be greater than 0',
      });
    }

    getDb().run(
      'DELETE FROM schedules WHERE device_id=? AND relay_no=?',
      [device.id, relay]
    );
    getDb().run(
      'UPDATE relays SET mode=?,forced_by=NULL WHERE device_id=? AND relay_no=?',
      ['auto', device.id, relay]
    );
    getDb().run(
      'INSERT INTO schedules(device_id,relay_no,on_minutes,off_minutes,enabled,started_at,phase) VALUES(?,?,?,?,?,?,?)',
      [device.id, relay, on, off, 1, now(), 'on']
    );

    services.device.applySchedules(device.id);
    logActivity(current(req), 'SET_SCHEDULE', device.id, relay, `ON ${on}m / OFF ${off}m`);
    saveDb();
    res.json({ ok: true });
  });

  app.patch('/api/devices/:id/schedule/:sid', requireAuth, (req, res) => {
    const device = allowedDevice(req, Number(req.params.id));
    if (!device) return res.status(403).json({ error: 'No access' });

    const schedule = one(
      'SELECT * FROM schedules WHERE id=? AND device_id=?',
      [req.params.sid, device.id]
    );

    if (!schedule) return res.status(404).json({ error: 'Schedule not found' });

    const enabled = req.body.enabled === false ? 0 : 1;
    getDb().run(
      'UPDATE schedules SET enabled=?,started_at=?,updated_at=? WHERE id=?',
      [enabled, now(), now(), schedule.id]
    );
    logActivity(
      current(req),
      enabled ? 'ENABLE_SCHEDULE' : 'DISABLE_SCHEDULE',
      device.id,
      schedule.relay_no
    );
    saveDb();
    res.json({ ok: true });
  });

  app.delete('/api/devices/:id/schedule/:sid', requireAuth, (req, res) => {
    const device = allowedDevice(req, Number(req.params.id));
    if (!device) return res.status(403).json({ error: 'No access' });

    const schedule = one(
      'SELECT * FROM schedules WHERE id=? AND device_id=?',
      [req.params.sid, device.id]
    );

    if (schedule) {
      getDb().run('DELETE FROM schedules WHERE id=?', [schedule.id]);

      if (!one(
        'SELECT id FROM schedules WHERE device_id=? AND relay_no=? AND enabled=1',
        [device.id, schedule.relay_no]
      )) {
        getDb().run(
          "UPDATE relays SET mode='manual' WHERE device_id=? AND relay_no=?",
          [device.id, schedule.relay_no]
        );
      }
    }

    saveDb();
    res.json({ ok: true });
  });

  // Admin/master monitoring of any device they are allowed to see.
  app.get('/api/monitor/device/:id', requireRole('admin', 'master'), (req, res) => {
    const device = allowedDevice(req, Number(req.params.id));
    if (!device) return res.status(403).json({ error: 'No access' });

    const status = deviceStatus(device.id);
    const users = rows(
      `SELECT u.id,u.name,u.username
       FROM device_users du
       JOIN accounts u ON u.id=du.user_id
       WHERE du.device_id=?
       ORDER BY u.name`,
      [device.id]
    );

    const activity = rows(
      `SELECT al.*,a.name actor_name,a.username actor_username
       FROM activity_log al
       LEFT JOIN accounts a ON a.id=al.actor_id
       WHERE al.device_id=?
       ORDER BY al.id DESC
       LIMIT 200`,
      [device.id]
    );

    res.json({ ...status, users, activity });
  });
}

module.exports = registerDeviceRoutes;
