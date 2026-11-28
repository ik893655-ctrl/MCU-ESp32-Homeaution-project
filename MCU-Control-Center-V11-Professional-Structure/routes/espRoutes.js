function registerEspRoutes(app, ctx) {
  const { db, services, auth } = ctx;
  const { getDb, one, rows, saveDb, now } = db;
  const { ip } = auth;
  const { seedRelays, deviceStatus } = services.device;

  // Generic microcontroller API. Any ESP32/ESP8266/Arduino-class board
  // that can make HTTP requests can use the device key.
  function espAuth(req, res, next) {
    const key = req.headers['x-device-key'] || req.query.key;
    const device = one(
      'SELECT * FROM devices WHERE device_key=? AND active=1',
      [key]
    );

    if (!device) {
      return res.status(401).json({ error: 'Invalid device key' });
    }

    req.device = device;
    next();
  }

  app.get('/api/esp/poll', espAuth, (req, res) => {
    const device = req.device;

    getDb().run(
      'UPDATE devices SET last_seen=?,ip_address=?,firmware=COALESCE(?,firmware) WHERE id=?',
      [now(), ip(req), req.query.firmware || null, device.id]
    );

    seedRelays(device.id, 16);
    const status = deviceStatus(device.id);
    saveDb();

    res.json({
      device_id: device.id,
      device_type: device.device_type,
      server_time: now(),
      relays: status.relays,
      schedules: status.schedules,
    });
  });

  app.post('/api/esp/state', espAuth, (req, res) => {
    const device = req.device;
    const relay = Number(req.body.relay);
    const state = Number(req.body.state) ? 1 : 0;

    if (relay < 1 || relay > 16) {
      return res.status(400).json({ error: 'Invalid load' });
    }

    getDb().run(
      'UPDATE relays SET state=?,updated_at=? WHERE device_id=? AND relay_no=?',
      [state, now(), device.id, relay]
    );
    getDb().run(
      'UPDATE devices SET last_seen=?,ip_address=? WHERE id=?',
      [now(), ip(req), device.id]
    );

    saveDb();
    res.json({ ok: true });
  });

  app.post('/api/esp/telemetry', espAuth, (req, res) => {
    const device = req.device;
    const temperature = Number.isFinite(Number(req.body.temperature))
      ? Number(req.body.temperature)
      : null;
    const humidity = Number.isFinite(Number(req.body.humidity))
      ? Number(req.body.humidity)
      : null;
    const voltage = Number.isFinite(Number(req.body.voltage))
      ? Number(req.body.voltage)
      : null;
    const current = Number.isFinite(Number(req.body.current))
      ? Number(req.body.current)
      : null;

    getDb().run(
      'INSERT INTO telemetry(device_id,temperature,humidity,voltage,current,raw_json) VALUES(?,?,?,?,?,?)',
      [device.id, temperature, humidity, voltage, current, JSON.stringify(req.body)]
    );

    getDb().run(
      'UPDATE devices SET last_seen=?,ip_address=?,firmware=COALESCE(?,firmware) WHERE id=?',
      [now(), ip(req), req.body.firmware || null, device.id]
    );

    saveDb();
    res.json({ ok: true });
  });

  app.get('/api/esp/config', espAuth, (req, res) => {
    const device = req.device;
    const relays = rows(
      'SELECT relay_no,name,gpio,icon,color,state FROM relays WHERE device_id=? ORDER BY relay_no',
      [device.id]
    );

    res.json({
      device_id: device.id,
      name: device.name,
      device_type: device.device_type,
      relay_count: relays.length,
      relays,
      server_time: now(),
    });
  });
}

module.exports = registerEspRoutes;
