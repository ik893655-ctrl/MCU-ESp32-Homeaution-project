# API Map

## Authentication

- `POST /api/master/login`
- `POST /api/admin/login`
- `POST /api/user/login`
- `POST /api/logout`
- `GET /api/me`
- `GET /api/public/admins`
- `POST /api/register/admin`
- `POST /api/register/user`

## Master

- `GET /api/master/summary`
- `POST /api/master/admins`
- `POST /api/master/users`
- `POST /api/master/devices`
- `POST /api/master/assign`
- `POST /api/master/device/:id/force`
- `GET /api/master/device/:id/monitor`
- `DELETE /api/master/admins/:id`
- `DELETE /api/master/users/:id`

## Admin

- `GET /api/admin/summary`
- `POST /api/admin/users`
- `DELETE /api/admin/users/:id`
- `POST /api/admin/devices`
- `POST /api/admin/assign`
- `POST /api/admin/device/:id/control`

## Device / Relay / Schedule

- `GET /api/devices`
- `GET /api/devices/:id/status`
- `GET /api/devices/:id/activity`
- `POST /api/devices/:id/relay`
- `POST /api/devices/:id/schedule`
- `PATCH /api/devices/:id/schedule/:sid`
- `DELETE /api/devices/:id/schedule/:sid`
- `GET /api/monitor/device/:id`

## GPIO / Firmware

- `GET /api/devices/:id/buttons`
- `PUT /api/devices/:id/buttons`
- `GET /api/devices/:id/firmware/code`
- `GET /api/devices/:id/firmware`

## ESP32 / Microcontroller

Device authentication uses the `x-device-key` header (or the existing query-key fallback).

- `GET /api/esp/poll`
- `POST /api/esp/state`
- `POST /api/esp/telemetry`
- `GET /api/esp/config`
