# Project Map - Easy Learning Guide

Start reading the backend in this order:

1. `server.js` - understand how the whole backend starts.
2. `config/config.js` - understand paths and port.
3. `database/database.js` - understand tables and SQL helper functions.
4. `middleware/auth.js` - understand login session and role/device permission.
5. `services/deviceService.js` - understand relay, schedule and device status logic.
6. `routes/authRoutes.js` - understand login/logout/registration API.
7. `routes/masterRoutes.js` - understand Master operations.
8. `routes/adminRoutes.js` - understand Admin operations.
9. `routes/deviceRoutes.js` - understand common relay/device/schedule APIs.
10. `routes/firmwareRoutes.js` - understand GPIO builder and firmware generation.
11. `routes/espRoutes.js` - understand ESP32 communication.
12. `public/js/master.js`, `admin.js`, `user.js` - understand frontend API calls.
13. `public/*.html` - understand the pages.
14. `public/css/style.css` - understand the UI styling.

## Main data flow

```text
Browser
  |
  | fetch('/api/...')
  v
Express route
  |
  v
Auth / permission check
  |
  v
Service logic
  |
  v
SQLite database
  |
  v
JSON response
  |
  v
Browser
```

## ESP32 flow

```text
ESP32
  |
  | x-device-key
  v
routes/espRoutes.js
  |
  v
database + deviceService
  |
  v
JSON response
  |
  v
ESP32 GPIO / Relay
```

## Important rule

The API endpoint names were kept the same as the original V11 project. The purpose of this refactor is organization and readability, not changing the application's features.
