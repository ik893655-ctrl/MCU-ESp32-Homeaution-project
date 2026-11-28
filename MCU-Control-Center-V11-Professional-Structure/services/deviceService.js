function createDeviceService(db, auth) {
  const { getDb, rows, one, now } = db;
  const { current, ip } = auth;

  function logActivity(actor, action, deviceId = null, relayNo = null, details = '') {
    getDb().run(
      'INSERT INTO activity_log(actor_id,actor_role,action,device_id,relay_no,details) VALUES(?,?,?,?,?,?)',
      [actor?.id || null, actor?.role || 'system', action, deviceId, relayNo, details]
    );
  }

  function logLogin(account, req) {
    getDb().run(
      'INSERT INTO login_history(user_id,login_at,ip_address,role) VALUES(?,?,?,?)',
      [account.id, now(), ip(req), account.role]
    );
  }

  function deviceFor(id) {
    return one('SELECT * FROM devices WHERE id=?', [id]);
  }

  function seedRelays(id, count = 8) {
    for (let i = 1; i <= count; i++) {
      if (!one('SELECT 1 FROM relays WHERE device_id=? AND relay_no=?', [id, i])) {
        getDb().run(
          'INSERT INTO relays(device_id,relay_no,name,gpio,icon,color,state) VALUES(?,?,?,?,?,?,0)',
          [id, i, `Button ${i}`, null, '⚡', '#2563eb']
        );
      }
    }
  }

  function applySchedules(deviceId) {
    const schedules = rows(
      'SELECT * FROM schedules WHERE device_id=? AND enabled=1',
      [deviceId]
    );
    const timestamp = Date.now();

    for (const schedule of schedules) {
      if (!schedule.on_minutes && !schedule.off_minutes) continue;

      let start = new Date(schedule.started_at).getTime();

      if (Number.isNaN(start)) {
        start = timestamp;
        getDb().run(
          'UPDATE schedules SET started_at=? WHERE id=?',
          [new Date(timestamp).toISOString(), schedule.id]
        );
      }

      const elapsed = Math.max(0, Math.floor((timestamp - start) / 60000));
      const cycle = Math.max(1, Number(schedule.on_minutes) + Number(schedule.off_minutes));
      const position = elapsed % cycle;
      const state = position < Number(schedule.on_minutes) ? 1 : 0;
      const phase = state ? 'on' : 'off';

      getDb().run('UPDATE schedules SET phase=? WHERE id=?', [phase, schedule.id]);

      const relay = one(
        'SELECT * FROM relays WHERE device_id=? AND relay_no=?',
        [deviceId, schedule.relay_no]
      );

      if (relay && relay.mode === 'auto' && Number(relay.state) !== state) {
        getDb().run(
          'UPDATE relays SET state=?,updated_at=? WHERE device_id=? AND relay_no=?',
          [state, new Date(timestamp).toISOString(), deviceId, schedule.relay_no]
        );
      }
    }
  }

  function setRelay(deviceId, relay, state, actor, force = false) {
    const device = deviceFor(deviceId);
    if (!device) return;

    const mode = force ? 'forced' : 'manual';

    if (!force) {
      getDb().run(
        'UPDATE schedules SET enabled=0,updated_at=? WHERE device_id=? AND relay_no=?',
        [now(), deviceId, relay]
      );
    }

    getDb().run(
      'UPDATE relays SET state=?,mode=?,forced_by=?,updated_at=? WHERE device_id=? AND relay_no=?',
      [state, mode, force ? (actor?.id || null) : null, now(), deviceId, relay]
    );

    getDb().run(
      'INSERT INTO commands(device_id,relay_no,state,source_user_id,source_role) VALUES(?,?,?,?,?)',
      [deviceId, relay, state, actor?.role === 'user' ? actor.id : null, actor?.role || 'system']
    );

    logActivity(
      actor,
      force ? 'MASTER_FORCE' : 'RELAY_CONTROL',
      deviceId,
      relay,
      `${state ? 'ON' : 'OFF'} (${mode})`
    );
  }

  function deviceStatus(id) {
    applySchedules(id);

    const device = deviceFor(id);
    const relays = rows(
      'SELECT relay_no,name,gpio,icon,color,state,mode,forced_by,updated_at FROM relays WHERE device_id=? ORDER BY relay_no',
      [id]
    );
    const schedules = rows(
      'SELECT id,relay_no,on_minutes,off_minutes,enabled,started_at,phase,updated_at FROM schedules WHERE device_id=? ORDER BY relay_no,id',
      [id]
    );
    const telemetry = one(
      'SELECT temperature,humidity,voltage,current,reported_at FROM telemetry WHERE device_id=? ORDER BY id DESC LIMIT 1',
      [id]
    );
    const online = !!(
      device &&
      device.last_seen &&
      (Date.now() - new Date(device.last_seen).getTime()) < 90000
    );

    return {
      device: { ...device, online },
      relays,
      schedules,
      telemetry,
    };
  }

  return {
    logActivity,
    logLogin,
    deviceFor,
    seedRelays,
    applySchedules,
    setRelay,
    deviceStatus,
  };
}

module.exports = createDeviceService;
