function registerFirmwareRoutes(app, ctx) {
  const { auth, services } = ctx;
  const { requireAuth, allowedDevice } = auth;
  const { getDeviceRelays, firmwareFor } = services.firmware;

  app.get('/api/devices/:id/buttons', requireAuth, (req, res) => {
    const device = allowedDevice(req, Number(req.params.id));
    if (!device) return res.status(403).json({ error: 'No access' });

    res.json({
      device,
      relays: getDeviceRelays(device.id),
      availableGpios: services.firmware.VALID_GPIO,
    });
  });

  app.put('/api/devices/:id/buttons', requireAuth, (req, res) => {
    const device = allowedDevice(req, Number(req.params.id));
    if (!device) return res.status(403).json({ error: 'No access' });

    const list = Array.isArray(req.body.buttons) ? req.body.buttons : [];

    if (!list.length || list.length > 16) {
      return res.status(400).json({ error: 'Select 1 to 16 buttons' });
    }

    const used = new Set();

    try {
      for (const button of list) {
        const relayNo = Number(button.relay_no);
        const gpio = Number(button.gpio);

        if (
          relayNo < 1 ||
          relayNo > 16 ||
          !services.firmware.VALID_GPIO.includes(gpio) ||
          used.has(gpio)
        ) {
          throw new Error('Each button needs a unique valid GPIO');
        }

        used.add(gpio);

        const name = String(button.name || `Load ${relayNo}`)
          .trim()
          .slice(0, 60) || `Load ${relayNo}`;
        const icon = String(button.icon || '⚡').slice(0, 8);
        const color = String(button.color || '#2563eb').match(/^#[0-9a-fA-F]{6}$/)
          ? String(button.color)
          : '#2563eb';

        ctx.db.getDb().run(
          'UPDATE relays SET name=?,gpio=?,icon=?,color=? WHERE device_id=? AND relay_no=?',
          [name, gpio, icon, color, device.id, relayNo]
        );
      }

      for (let i = 1; i <= 16; i++) {
        if (!list.some(item => Number(item.relay_no) === i)) {
          ctx.db.getDb().run(
            'UPDATE relays SET name=?,gpio=?,icon=?,color=? WHERE device_id=? AND relay_no=?',
            [`Load ${i}`, null, '⚡', '#2563eb', device.id, i]
          );
        }
      }

      ctx.services.device.logActivity(
        ctx.auth.current(req),
        'CONFIGURE_BUTTONS',
        device.id,
        null,
        `Configured ${list.length} buttons`
      );
      ctx.db.saveDb();

      res.json({ ok: true, relays: getDeviceRelays(device.id) });
    } catch (error) {
      res.status(400).json({
        error: error.message || 'Invalid button configuration',
      });
    }
  });

  app.get('/api/devices/:id/firmware/code', requireAuth, (req, res) => {
    const device = allowedDevice(req, Number(req.params.id));
    if (!device) return res.status(403).json({ error: 'No access' });

    const relays = getDeviceRelays(device.id);
    const active = relays.filter(
      relay => relay.gpio !== null && relay.gpio !== undefined
    );

    if (!active.length) {
      return res.status(400).json({ error: 'No buttons configured' });
    }

    const serverUrl = `${req.protocol}://${req.get('host')}`;
    const code = firmwareFor(
      device,
      relays.map(relay => ({
        ...relay,
        gpio: relay.gpio === null ? -1 : relay.gpio,
      })),
      serverUrl
    );

    res.json({
      ok: true,
      device,
      serverUrl,
      code,
      buttonCount: active.length,
    });
  });

  app.get('/api/devices/:id/firmware', requireAuth, (req, res) => {
    const device = allowedDevice(req, Number(req.params.id));
    if (!device) return res.status(403).json({ error: 'No access' });

    const relays = getDeviceRelays(device.id);

    if (!relays.length) {
      return res.status(400).json({ error: 'No buttons configured' });
    }

    if (relays.filter(relay => relay.gpio !== null).length < 1) {
      return res.status(400).json({ error: 'Configure at least one GPIO' });
    }

    const serverUrl = `${req.protocol}://${req.get('host')}`;
    const code = firmwareFor(
      device,
      relays.map(relay => ({
        ...relay,
        gpio: relay.gpio === null ? -1 : relay.gpio,
      })),
      serverUrl
    );

    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${String(device.name).replace(/[^a-z0-9_-]/gi, '_')}_ESP32.ino"`
    );
    res.send(code);
  });
}

module.exports = registerFirmwareRoutes;
