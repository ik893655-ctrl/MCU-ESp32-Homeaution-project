const registerAuthRoutes = require('./authRoutes');
const registerMasterRoutes = require('./masterRoutes');
const registerAdminRoutes = require('./adminRoutes');
const registerDeviceRoutes = require('./deviceRoutes');
const registerFirmwareRoutes = require('./firmwareRoutes');
const registerEspRoutes = require('./espRoutes');

function registerRoutes(app, ctx) {
  registerAuthRoutes(app, ctx);
  registerMasterRoutes(app, ctx);
  registerAdminRoutes(app, ctx);
  registerDeviceRoutes(app, ctx);
  registerFirmwareRoutes(app, ctx);
  registerEspRoutes(app, ctx);
}

module.exports = registerRoutes;
