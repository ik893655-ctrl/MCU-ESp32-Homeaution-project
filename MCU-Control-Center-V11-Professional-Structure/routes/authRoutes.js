const bcrypt = require('bcryptjs');

function registerAuthRoutes(app, ctx) {
  const { db, auth, services } = ctx;
  const { one, rows, saveDb, getDb, now } = db;
  const { current, requireAuth } = auth;
  const { logLogin, logActivity } = services.device;

  app.get('/', (req, res) => {
    res.sendFile(ctx.path.loginPage);
  });

  function doLogin(req, res, role, redirect) {
    const username = String(req.body.username || '').trim();
    const password = String(req.body.password || '');
    const account = one('SELECT * FROM accounts WHERE username=? AND active=1', [username]);

    if (
      !account ||
      account.role !== role ||
      !bcrypt.compareSync(password, account.password_hash)
    ) {
      return res.status(401).json({ error: 'Invalid credentials for this login panel' });
    }

    req.session.account = {
      id: account.id,
      name: account.name,
      username: account.username,
      role: account.role,
      admin_id: account.admin_id,
    };

    logLogin(account, req);
    logActivity(account, 'LOGIN');
    saveDb();

    res.json({ ok: true, redirect });
  }

  app.post('/api/master/login', (req, res) =>
    doLogin(req, res, 'master', '/master.html')
  );

  app.post('/api/admin/login', (req, res) =>
    doLogin(req, res, 'admin', '/admin.html')
  );

  app.post('/api/user/login', (req, res) =>
    doLogin(req, res, 'user', '/user.html')
  );

  app.post('/api/logout', (req, res) => {
    const account = current(req);

    if (account) {
      const last = one(
        'SELECT id FROM login_history WHERE user_id=? AND logout_at IS NULL ORDER BY id DESC LIMIT 1',
        [account.id]
      );

      if (last) {
        getDb().run(
          'UPDATE login_history SET logout_at=? WHERE id=?',
          [now(), last.id]
        );
      }

      logActivity(account, 'LOGOUT');
      saveDb();
    }

    req.session.destroy(() => res.json({ ok: true }));
  });

  app.get('/api/me', requireAuth, (req, res) => {
    res.json({ user: current(req) });
  });

  // Public registration, deliberately separate from each login panel.
  function register(role) {
    return (req, res) => {
      const name = String(req.body.name || '').trim();
      const username = String(req.body.username || '').trim();
      const password = String(req.body.password || '');

      if (!name || !username || password.length < 6) {
        return res.status(400).json({
          error: 'Name, username and password (minimum 6 characters) are required',
        });
      }

      try {
        getDb().run(
          'INSERT INTO accounts(name,username,password_hash,role) VALUES(?,?,?,?)',
          [name, username, bcrypt.hashSync(password, 12), role]
        );
        saveDb();
        res.json({
          ok: true,
          message: `${role === 'admin' ? 'Admin' : 'User'} registration successful.`,
        });
      } catch (error) {
        res.status(400).json({ error: 'Username already exists' });
      }
    };
  }

  app.get('/api/public/admins', (req, res) => {
    res.json({
      admins: rows(
        "SELECT id,name,username FROM accounts WHERE role='admin' AND active=1 ORDER BY name"
      ),
    });
  });

  app.post('/api/register/admin', register('admin'));

  app.post('/api/register/user', (req, res) => {
    const name = String(req.body.name || '').trim();
    const username = String(req.body.username || '').trim();
    const password = String(req.body.password || '');
    const admin_id = Number(req.body.admin_id || 0);

    if (!name || !username || password.length < 6 || !admin_id) {
      return res.status(400).json({
        error: 'Name, username, password (minimum 6 characters) and Admin are required',
      });
    }

    if (!one("SELECT id FROM accounts WHERE id=? AND role='admin' AND active=1", [admin_id])) {
      return res.status(400).json({ error: 'Invalid Admin' });
    }

    try {
      getDb().run(
        'INSERT INTO accounts(name,username,password_hash,role,admin_id) VALUES(?,?,?,?,?)',
        [name, username, bcrypt.hashSync(password, 12), 'user', admin_id]
      );
      saveDb();
      res.json({
        ok: true,
        message: 'User registration successful. The Admin can now assign a device.',
      });
    } catch (error) {
      res.status(400).json({ error: 'Username already exists' });
    }
  });
}

module.exports = registerAuthRoutes;
