# STIVIE — Agente Inteligente y Sistema de Acceso Remoto 24/7

Documentación técnica dedicada exclusivamente a **STIVIE** (`server/STIVIE.cs` / `public/STIVIE.exe`) y a toda su arquitectura de **asistencia remota, monitoreo en vivo tipo mosaico y control multiplataforma**.

---

## 1. ¿Qué es STIVIE?

**STIVIE** es el agente nativo de Windows desarrollado en C# (.NET Framework) para **Tay-Audit**. Opera en segundo plano sin ventana de consola, se inicia automáticamente con el sistema y se acopla al lateral de la pantalla principal (incluso en configuraciones multimonitor) respetando el modo claro/oscuro de la plataforma.

### Capacidades principales del agente
- **Asistencia y Mesa de Ayuda integrada**: permite a los usuarios reportar incidencias directamente desde su estación y recibir respuestas asistidas por IA (Llama + base de conocimiento aprendida de tickets resueltos, sin exponer paneles internos en la web).
- **Notificaciones en tiempo real**: alerta visual y sonora en plataforma y escritorio cuando ingresan o se atienden casos.
- **Inventario automático con cronología**: al ejecutarse por primera vez en un equipo nuevo levanta el hardware/SO y lo registra en el inventario manteniendo el historial cronológico sin sobrescribir ni duplicar en cada reinicio.
- **Despliegue compatible con entornos corporativos (GPO)**:
  - **Modo Web/PowerShell**: `irm https://tay-audit.pages.dev/api/agent/run | iex`
  - **Modo Ejecutable Nativo (`STIVIE.exe`)**: funciona en equipos dentro de dominio donde `cmd.exe` o PowerShell están bloqueados por GPO, conservando el 100% de las funciones remotas (asistencia remota, duplicado de pantalla, reinicio y apagado).
- **Auto-actualización remota (`update_stivie`)**: permite actualizar el agente en uno o múltiples equipos encendidos directamente desde el Mosaico web sin intervención física.

---

## 2. Arquitectura de Acceso Remoto en Tiempo Real

El acceso remoto de STIVIE funciona desde cualquier red (LAN o Internet 24/7) sin requerir apertura de puertos ni herramientas externas visibles como AnyDesk o RustDesk.

```
[Navegador / APK (RemoteViewer.tsx)]
          │  WebSocket (?session=rem_...&role=viewer)
          ▼
[Cloudflare Worker: tay-audit-relay (RemoteRelayDO)]
          ▲  WebSocket (?session=rem_...&role=host)
          │
[STIVIE.exe en PC Cliente (server/STIVIE.cs)]
```

### Flujo de una sesión remota (1-clic / doble clic)
1. **Solicitud**: Desde **Mosaico** (`VeyonMonitorGrid.tsx`) o desde un ticket (`CompactReportCard.tsx`), el técnico hace doble clic (o usa el menú rápido por pulsación larga) para conectar.
2. **Creación de sesión**: El frontend llama a `POST /api/remote/session` en Cloudflare Pages (`functions/[[route]].js`), generando un `sessionId` seguro (`rem_<timestamp>_<shortUuid>` con `crypto.randomUUID()`) en D1 (`remote_sessions`) y encolando el comando `remote_assist_request` para el hostname destino. Se abre automáticamente una nueva pestaña hacia `/?view=remote&session=<sessionId>`.
3. **Autorización explícita del usuario**: STIVIE recibe `remote_assist_request` y muestra una ventana emergente al usuario de la PC cliente informando que Soporte TI solicita conectarse, con botones **Aceptar** y **Rechazar** (ninguna conexión remota entra sin autorización del usuario).
4. **Canal WebSocket de baja latencia**: Al aceptar, tanto STIVIE (`role=host`) como `RemoteViewer.tsx` (`role=viewer`) se conectan al Durable Object `RemoteRelayDO` en `tay-audit-relay`.
5. **Control remoto nativo en Windows**: Los eventos enviados desde el navegador/móvil se inyectan directamente en el sistema operativo mediante `user32.dll` (`SendInput`, `mouse_event`, `keybd_event`):
   - Ratón: movimiento (`mm`), clic izquierdo/derecho/central (`md`, `mu`) y rueda (`wh`).
   - Teclado: pulsación y liberación de teclas (`kd`, `ku`) mediante códigos Virtual-Key (`vk`).
   - Indicador en cliente: muestra un punto discreto indicando que soporte/operaciones está conectado.

---

## 3. Optimización de Fluidez, FPS y Calidad de Imagen

Para lograr respuesta inmediata y nitidez sin saturar la red ni la cuota de Cloudflare:
- **Renderizado sin acumulación de lag (`RemoteViewer.tsx`)**:
  - Uso de `ImageBitmap` + `requestAnimationFrame` (`drawLatestBitmap`) para descartar cuadros intermedios atrasados y dibujar únicamente el frame más reciente sobre un `<canvas>` con `imageSmoothingQuality = 'high'`.
  - Protocolo de control de flujo mediante `frame_ack` por WebSocket para sincronizar la cadencia entre host y visor.
- **Envío inmediato de entradas**:
  - Los clics y teclas se envían inmediatamente por WebSocket (`{ inputs: [evt] }`), con respaldo automático por HTTP (`api.sendRemoteSessionInput`) si el socket aún no está abierto o hay microcortes.
- **Control de cuota**:
  - El tráfico pesado de streaming viaja por `RemoteRelayDO` (Worker dedicado `tay-audit-relay`), aislado de las consultas D1 de otros proyectos.

---

## 4. Mosaico de Supervisión en Tiempo Real (`VeyonMonitorGrid.tsx` + `MonitorRoomDO`)

La pestaña **Soporte → Mosaico** centraliza la supervisión y control de toda la flota conectada:

### Supervisión en vivo bajo demanda
- **Vista en Vivo: ON / OFF**: cuando está activa, `VeyonMonitorGrid` notifica a `MonitorRoomDO` (`watchMonitorRoom`) y STIVIE ejecuta `EnsureMonitorThumbnailLoop`, enviando miniaturas ligeras (`320x180` JPEG) por `POST /monitor/thumb` únicamente mientras un operador está observando.
- **Auto-pausa inteligente**: el monitoreo en vivo se pausa automáticamente tras **10 minutos** continuos para ahorrar recursos y cuota de Cloudflare.

### Organización y acciones
- **Categorías y nombres personalizados**: permite agrupar estaciones por área/laboratorio y asignar alias personalizados (persistidos en D1 vía `/api/monitor/prefs`), además de filtrar entre `STIVIE` y `Todos` o buscar por nombre, usuario o IP.
- **Acción individual (mantener presionado ~420 ms o clic derecho)**: despliega un menú animado de **solo iconos** sobre la tarjeta del equipo:
  - Conectar Remoto
  - Duplicar Pantalla (`display_clone`)
  - Reiniciar (con confirmación en línea)
  - Apagar (con confirmación en línea)
- **Acción múltiple (seleccionando 2 o más equipos)**: despliega la barra superior de lote para ejecutar simultáneamente sobre los seleccionados:
  - **Duplicar Pantalla**
  - **Reiniciar**
  - **Apagar**
  - **Actualizar STIVIE** (se ejecuta exclusivamente sobre las PC seleccionadas que estén encendidas y con STIVIE activo)
  - **Asignar Categoría**

---

## 5. Control Remoto en Dispositivos Móviles (`AnyDeskRadialMenu.tsx`)

Cuando el visor remoto se abre desde un teléfono o tablet (navegador o APK Android), `RemoteViewer.tsx` integra una rueda radial flotante animada inspirada en AnyDesk con funciones no redundantes:
- **Modo Touchpad vs Toque directo**: alterna entre cursor relativo tipo touchpad o toque absoluto en pantalla.
- **Bloqueo de scroll / gesto**: evita que la página se desplace mientras se opera el escritorio remoto.
- **Control On / Off**: alterna entre modo solo visualización y control activo.
- **Clic derecho rápido**: envío directo de clic secundario desde pantalla táctil.
- **Teclado móvil dedicado**: abre el teclado virtual del dispositivo (`keyboardInputRef`) y transmite pulsaciones hacia Windows.
- **Zoom / Escala nativa y Pantalla completa**.
- **Finalizar sesión**.

---

## 6. Seguridad del Acceso Remoto

- **Autorización obligatoria**: ninguna sesión remota se inicia sin que el usuario en la PC cliente pulse **Aceptar** en STIVIE.
- **Validación en Edge (`relay-worker/src/index.js`)**:
  - `session` validado estrictamente con `/^[a-zA-Z0-9_-]{8,96}$/`.
  - `room` validado con `/^[a-zA-Z0-9_-]{1,64}$/` y `host` con `/^[A-Z0-9._-]{1,64}$/`.
  - Límite de tamaño en mensajes WebSocket (`<= 2 MB` desde host, `<= 64 KB` desde visor) y miniaturas (`<= 120 KB`).
  - Cabeceras `X-Content-Type-Options: nosniff` y `X-Robots-Tag: noindex, nofollow, noarchive`.
- **Limpieza automática**: `MonitorRoomDO` expira miniaturas inactivas después de 25 segundos.

---

## 7. Archivos Clave Relacionados

| Archivo | Función |
|---------|---------|
| `server/STIVIE.cs` | Código fuente del agente Windows (UI, auto-inventario, captura, miniaturas y `user32.dll` input) |
| `public/STIVIE.exe` | Ejecutable compilado distribuido a estaciones Windows |
| `functions/_stivieCsSource.js` | Fuente embebida (`STIVIE_CS_BASE64`) para despliegue PowerShell y auto-update |
| `relay-worker/src/index.js` | Worker con `RemoteRelayDO` (WebSocket remoto) y `MonitorRoomDO` (miniaturas Mosaico) |
| `functions/[[route]].js` | Endpoints `/api/remote/*`, `/api/monitor/*` y cola de comandos en D1 |
| `src/components/RemoteViewer.tsx` | Visor remoto HTML5 Canvas de baja latencia |
| `src/components/AnyDeskRadialMenu.tsx` | Menú radial táctil para control remoto en móviles |
| `src/components/VeyonMonitorGrid.tsx` | Mosaico de monitoreo en vivo y acciones individuales/lote |
