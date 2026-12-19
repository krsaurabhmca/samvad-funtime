# Samvad (Funtime) — Messaging & Document Vault Platform

WhatsApp-style **1-to-1 Chat**, **Group Chats** (admin controls, group icons, admin-only posting, no phone number exposure), **Broadcast Lists** (1-to-1 fan-out), **24h Statuses** (text, link, image + view counts & viewers), **Voice Notes**, **Multi-File Uploads**, **Swipe-to-Reply**, **Pin/Delete Chat by Swipe**, **Per-Chat Files Vault**, **Real-time WebSockets**, **FCM Push Notifications**, and **API Keys / Webhooks**.

---

## Project Structure

- `backend/` — Go REST API, WebSocket hub, MySQL migrations (`001`–`005`), SHA-256 deduplicated document storage, status/broadcast services, live FCM HTTP v1 push dispatcher (`internal/push`), and developer API/webhooks
- `packages/shared/` — Shared TypeScript types, `FuntimeClient`, `FuntimeSocket`, and formatting helpers
- `apps/web/` — React + Vite + Tailwind CSS WhatsApp-style Web App
- `apps/android/` — Native Kotlin + Jetpack Compose Android App (**Samvad**, `com.offerplant.app`) with full-screen Auth, Chats, Status, Group/Broadcast creation, Profile & Settings, and FCM push support

---

## Important Environment, Server & Secret Configuration

### 1. Live URLs & Ports
- **Live API Domain:** `https://api.offerplant.com`
- **Live Web Frontend:** `https://chat.offerplant.com`
- **Backend HTTP Port:** `8090` (aaPanel Nginx reverse proxy forwards `https://api.offerplant.com` -> `http://127.0.0.1:8090`)
- **Health Check:** `https://api.offerplant.com/health` (`http://127.0.0.1:8090/health`)
- **API Docs:** `https://api.offerplant.com/docs`

### 2. MySQL Database & Backend `.env` (`backend/.env`)
```env
APP_PORT=8090
APP_ENV=production

DB_DSN=op_chat:@Chat_2001@tcp(127.0.0.1:3306)/op_chat?charset=utf8mb4&parseTime=True&loc=Local&multiStatements=true
DB_AUTO_CREATE=false

JWT_SECRET=funtime-dev-secret-change-in-production-32chars
JWT_TTL_HOURS=168

STORAGE_DIR=./storage_data
MAX_UPLOAD_MB=50

CORS_ALLOWED_ORIGINS=https://chat.offerplant.com,http://localhost:5173,http://localhost:3000,http://localhost:8081
FCM_CREDENTIALS_FILE=./firebase-service-account.json
```
*(In local dev, `backend/.env` has `APP_ENV=development` and `DB_AUTO_CREATE=true`. Embedded migrations `backend/internal/db/migrations/001`–`005` run automatically at startup. `config.Load()` automatically falls back to `.env` and `firebase-service-account.json` next to the `funtime-server` executable.)*

### 3. Web Frontend Production Env (`apps/web/.env.production.local`)
```env
VITE_API_URL=https://api.offerplant.com
```

### 4. Android Play Store & Signing Keystore (`apps/android/gradle.properties`)
- **App Name:** `Funtime`
- **Package / Application ID:** `com.offerplant.app`
- **Version:** `versionCode = 13`, `versionName = "1.6.3"`
- **SDK Levels:** `minSdk = 24`, `compileSdk = 36`, `targetSdk = 36`
- **Keystore File:** `samvad.keystore` (copied in both repo root and `apps/android/app/samvad.keystore`)
- **Keystore Alias:** `samvad`
- **Store Password:** `Plant!2017`
- **Key Password:** `Plant!2017`
- **Certificate SHA-256:** `92:4E:B2:9B:7A:D4:21:CE:3F:B7:E2:D5:2D:1C:18:A9:16:DC:0A:B0:46:0E:BB:15:77:12:0B:73:5B:CF:6B:0A`
- **Owner DN:** `CN=OfferPlant Technologies, OU=Offerplant, O=OfferPlant Technologies Pvt Ltd, L=Chapra, ST=Bihar, C=IN`

### 5. Firebase Cloud Messaging (`google-services.json`)
- **Firebase Project ID:** `samvad-f9b49`
- **Project Number:** `1069368878742`
- **Mobile SDK App ID:** `1:1069368878742:android:8daa2fc5f58c97453944b7`
- **Package Name:** `com.offerplant.app`
- **Service Account Email (Backend FCM HTTP v1):** `firebase-adminsdk-fbsvc@samvad-f9b49.iam.gserviceaccount.com`
- Located at repo root (`google-services.json`) and `apps/android/app/google-services.json`.
- Backend Firebase Admin JSON (`backend/firebase-service-account.json`) is **git-ignored** for security; upload it directly alongside `funtime-server` on the VPS.

---

## Build & Deployment Commands

### Backend (Tests & Linux Server Binary)
```powershell
cd d:\laragon\www\funtime
npm run backend:test

cd d:\laragon\www\funtime\backend
$env:GOOS="linux"; $env:GOARCH="amd64"; $env:CGO_ENABLED="0"
go build -o funtime-server ./cmd/server
```
On aaPanel server (`/www/wwwroot/funtime-api`):
```bash
chmod 600 ./firebase-service-account.json
chmod +x ./funtime-server
```

### Web Frontend (Typecheck, Build & Zip)
```powershell
cd d:\laragon\www\funtime
npm run typecheck
npm run build --workspace=@funtime/web
Compress-Archive -Path .\apps\web\dist\* -DestinationPath .\web-dist.zip -Force
```

### Android App (Play Store `.aab` & Signed `.apk`)
```powershell
cd d:\laragon\www\funtime\apps\android
& "$env:USERPROFILE\.gradle\wrapper\dists\gradle-8.11.1-bin\bpt9gzteqjrbo1mjrsomdt32c\gradle-8.11.1\bin\gradle.bat" bundleRelease assembleRelease
```
- **Play Store App Bundle:** `apps/android/app/build/outputs/bundle/release/app-release.aab`
- **Signed Release APK:** `apps/android/app/build/outputs/apk/release/app-release.apk`


### API Documentation
- Full REST, WebSocket, Media & Webhook documentation with examples: [API_DOCS.md](./API_DOCS.md)
- Live Swagger UI: `https://api.offerplant.com/docs` (`/openapi.json`)
