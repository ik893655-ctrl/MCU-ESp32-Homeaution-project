const path = require('path');

const PORT = process.env.PORT || 3000;
const DB_FILE = path.join(__dirname, '..', 'database.sqlite');
const PUBLIC_DIR = path.join(__dirname, '..', 'public');

module.exports = {
  PORT,
  DB_FILE,
  PUBLIC_DIR,
};
