# Guía Completa del Proyecto: Tay-Audit + STIVIE

Documentación técnica integral para levantar, mantener, asegurar y compilar **Tay-Audit** (Inventario TI, Mesa de Ayuda, Mosaico en tiempo real, Asistencia Remota 24/7 y App Android).

---

## 1. Arquitectura General

| Capa | Tecnología | Ubicación |
|------|-----------|-----------|
| **Frontend Web / PWA** | React 19 + TypeScript + Vite 8 | `src/` |
| **Backend Edge 24/7** | Cloudflare Pages Functions (`onRequest`) | `functions/[[route]].js` |
| **Base de Datos Global** | Cloudflare D1 (`tay-audit-db`, binding `DB`) | `wrangler.toml`, `migrations/` |
| **Relay WebSocket & Mosaico** | Cloudflare Workers + Durable Objects (`RemoteRelayDO`, `MonitorRoomDO`) | `relay-worker/` |
| **Agente Windows (STIVIE)** | C# (.NET Framework `csc.exe`) compilado a `STIVIE.exe` | `server/STIVIE.cs`, `public/STIVIE.exe`, `functions/_stivieCsSource.js` |
| **App Android (APK)** | Capacitor 8 + Gradle (`com.tayaudit.app`) | `android/`, `capacitor.config.ts` |
| **Servidor Local LAN (opcional)** | Node.js + Express + SQLite (`tay_audit.db`) | `server/index.js`, `server/db.js` |

---

## 2. Requisitos Previos

- **Node.js** 20+ y **npm**
- **Wrangler CLI** (`npm install` ya lo incluye en `devDependencies`: `wrangler`) con sesión iniciada (`npx wrangler login`)
- **Java JDK 17 / 21** y **Android SDK** (para compilar la APK con Gradle)
- **.NET Framework 4.x** en Windows (`C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe`) si necesitas recompilar `STIVIE.exe`
- **Git** configurado con acceso al repositorio (`https://github.com/Tayron211/Tay-audit`)

---

## 3. Instalación y Desarrollo Local

```powershell
# 1. Instalar dependencias
npm install

# 2. Iniciar frontend + servidor local (opcional)
npm run dev

# 3. Solo frontend Vite
npm run client

# 4. Compilar producción y validar TypeScript
npm run build
```

---

## 4. Despliegue en Cloudflare (24/7)

### 4.1 Base de Datos D1 (`tay-audit-db`)
El binding `DB` está declarado en `wrangler.toml`. El esquema se inicializa y migra automáticamente mediante `ensureSchema(db)` en `functions/[[route]].js`, aunque también existen scripts SQL de respaldo en `migrations/`.

### 4.2 Desplegar Relay Worker (`tay-audit-relay`)
Gestiona el streaming remoto `TYT1` (`RemoteRelayDO`) y las miniaturas del Mosaico (`MonitorRoomDO`) con observabilidad y trazas activadas en `relay-worker/wrangler.toml`:

```powershell
cd relay-worker
npx wrangler deploy
cd ..
```

### 4.3 Desplegar Cloudflare Pages (`tay-audit`)
```powershell
npm run build
npx wrangler pages deploy dist --project-name=tay-audit --branch=main --commit-dirty=true
```

URL pública: `https://tay-audit.pages.dev`

---

## 5. Compilación de STIVIE (`STIVIE.exe`)

Cuando modifiques `server/STIVIE.cs`:
1. Compila con `csc.exe` (incluyendo `server/stivie-icon.ico`) hacia `server/STIVIE.exe` y copia a `public/STIVIE.exe`.
2. Regenera `functions/_stivieCsSource.js` (exportando `STIVIE_CS_BASE64`) para que las instalaciones vía PowerShell (`irm https://tay-audit.pages.dev/api/agent/run | iex`) y el auto-updater remoto entreguen la versión actualizada.

---

## 6. Compilación de la APK Android

```powershell
# 1. Compilar assets web
npm run build

# 2. Sincronizar con Capacitor Android
npx cap sync android

# 3. Compilar APK Release / Debug con Gradle
cd android
.\gradlew.bat assembleDebug
cd ..

# 4. Copiar APK generada a public/TayAudit.apk para descarga directa desde la web
Copy-Item "android\app\build\outputs\apk\debug\app-debug.apk" "public\TayAudit.apk" -Force
```

---

## 7. Seguridad y Protección Implementada

- **Sin Source Maps en Producción**: `vite.config.ts` fuerza `build.sourcemap = false`, minificación `esbuild` y eliminación de `debugger`.
- **Anti-Scraping / Anti-Agentes Externos**:
  - `public/robots.txt` bloquea rastreadores generales y bots de IA (`GPTBot`, `CCBot`, `ClaudeBot`, `Bytespider`, `Google-Extended`, `PerplexityBot`, etc.).
  - `public/_headers` y `functions/[[route]].js` aplican `X-Robots-Tag: noindex, nofollow, noarchive, nosnippet`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Strict-Transport-Security` y `Content-Security-Policy`.
  - `functions/[[route]].js` bloquea User-Agents de herramientas de clonación/scraping (`HTTrack`, `WebCopier`, `SiteSucker`, `Scrapy`, `Go-http-client`, `python-requests`, bots IA) sin afectar navegadores, `STIVIE`, PowerShell ni la APK Android.
  - `src/main.tsx` bloquea atajos `Ctrl+U` / `Ctrl+S` para evitar descarga directa del documento HTML/código desde navegador.
- **Durable Objects & Workers (`relay-worker`)**:
  - Validación estricta de parámetros `session`, `room` y `host` por regex, límite de tamaño en frames WebSocket (`<= 2 MB` host, `<= 64 KB` viewer), límites en miniaturas (`<= 120 KB`), y `[observability]` + `[observability.traces]` habilitados.
- **Consultas SQL Parametrizadas**: Todas las operaciones en D1 utilizan `.prepare(...).bind(...)` con `crypto.randomUUID()` para IDs seguros.

---

## 8. Flujo de Actualización Rápida (Código + Nube + GitHub)

```powershell
npm run build
npx wrangler pages deploy dist --project-name=tay-audit --branch=main --commit-dirty=true
git add -A
git commit -m "chore: update release"
git push origin main
```
