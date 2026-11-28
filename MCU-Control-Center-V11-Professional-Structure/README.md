# MCU Control Center V11 - Role Access

This version keeps the existing frontend, API paths, database behavior and ESP32 communication, but organizes the Node.js backend into separate files so the project is easier to understand and maintain.

## Run

```powershell
npm install
npm start
```

Open:

```text
http://localhost:3000
```

Default Master:

```text
Username: ik
Password: 123456
```

## Backend structure

```text
MCU-Control-Center-V11-Role-Access/
│
├── config/
│   └── config.js
│
├── database/
│   └── database.js
│
├── middleware/
│   └── auth.js
│
├── services/
│   ├── deviceService.js
│   └── firmwareService.js
│
├── routes/
│   ├── index.js
│   ├── authRoutes.js
│   ├── masterRoutes.js
│   ├── adminRoutes.js
│   ├── deviceRoutes.js
│   ├── firmwareRoutes.js
│   └── espRoutes.js
│
├── public/
│   ├── css/
│   │   └── style.css
│   ├── js/
│   │   ├── admin.js
│   │   ├── master.js
│   │   └── user.js
│   └── *.html
│
├── package.json
├── README.md
└── server.js
```

## What each part does

- `server.js` - starts Express, session, static files, routes and database.
- `config/config.js` - port, database path and public-folder path.
- `database/database.js` - SQLite database creation, migration and SQL helpers.
- `middleware/auth.js` - login session, role checking and device permission checking.
- `services/deviceService.js` - relay, schedule, device status and activity logic.
- `services/firmwareService.js` - GPIO configuration and ESP32 firmware generation.
- `routes/authRoutes.js` - login, logout and registration APIs.
- `routes/masterRoutes.js` - Master APIs.
- `routes/adminRoutes.js` - Admin APIs.
- `routes/deviceRoutes.js` - shared device, relay, schedule and monitoring APIs.
- `routes/firmwareRoutes.js` - button/GPIO and firmware APIs.
- `routes/espRoutes.js` - ESP32/microcontroller APIs.
- `routes/index.js` - connects all route modules to Express.

## Important

The original API URLs are intentionally kept the same. Existing frontend JavaScript and generated ESP32 firmware can continue using the same endpoints.
