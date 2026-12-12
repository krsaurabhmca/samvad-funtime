# Funtime

Simple, fast chat and document-sharing platform (**1-to-1**, **Group Chats**, **Real-time WebSockets**, **Per-Chat Documents Vault**, **API Keys & Webhooks**) built with **Go + MySQL 8.4 + React + React Native (Expo)**.

## Structure

- `backend/` — Go REST API, WebSocket hub, MySQL 8.4 migrations, SHA-256 deduplicated document storage, API keys & webhooks
- `packages/shared/` — Shared TypeScript types, `FuntimeClient`, `FuntimeSocket`, and formatting helpers
- `apps/web/` — React + Vite + Tailwind Web app
- `apps/mobile/` — React Native (Expo) Android app

## Quick Start

### 1. Start MySQL & Go Backend
1. Start **MySQL 8.4** (e.g. in Laragon).
2. Verify `backend/.env` (default uses `root` with empty password on `127.0.0.1:3306`; database `funtime` is auto-created).
3. Run:
   ```powershell
   cd d:\laragon\www\funtime\backend
   go run ./cmd/server
   ```
   - Health check: `http://localhost:8080/health`
   - Swagger API Docs: `http://localhost:8080/docs`

### 2. Start React Web App
```powershell
cd d:\laragon\www\funtime
npm run web:dev
```
Open `http://localhost:5173`.

### 3. Start React Native Android App (Expo)
```powershell
cd d:\laragon\www\funtime
npm run mobile:android
```
*(In the Android app login screen, `http://10.0.2.2:8080` connects to your PC from an Android Emulator; for a physical phone on Wi-Fi, enter your PC's LAN IP like `http://192.168.1.50:8080`.)*
