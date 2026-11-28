const express = require('express');
const session = require('express-session');
const path = require('path');

const { PORT, PUBLIC_DIR } = require('./config/config');
const database = require('./database/database');
const createAuthMiddleware = require('./middleware/auth');
const createDeviceService = require('./services/deviceService');
const createFirmwareService = require('./services/firmwareService');
const registerRoutes = require('./routes');

const app = express();
const auth = createAuthMiddleware(database);
const deviceService = createDeviceService(database, auth);
const firmwareService = createFirmwareService(database, deviceService);

const context = {
  db: database,
  auth,
  services: {
    device: deviceService,
    firmware: firmwareService,
  },
  path: {
    loginPage: path.join(PUBLIC_DIR, 'login.html'),
  },
};

// -----------------------------------------------------
// Middleware
// -----------------------------------------------------
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true }));

app.use(
  session({
    secret: process.env.SESSION_SECRET || 'change-this-secret-in-production',
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: 'lax',
      secure: false,
      maxAge: 24 * 60 * 60 * 1000,
    },
  })
);

app.use(express.static(PUBLIC_DIR));

// -----------------------------------------------------
// API Routes
// -----------------------------------------------------
registerRoutes(app, context);

// -----------------------------------------------------
// Start server only after database initialization
// -----------------------------------------------------
database
  .initDatabase()
  .then(() => {
    app.listen(PORT, () => {
      console.log(`Server running: http://localhost:${PORT}`);
    });
  })
  .catch(error => {
    console.error(error);
    process.exit(1);
  });
