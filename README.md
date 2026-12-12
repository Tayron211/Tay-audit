# 🛡️ Tay-Audit + STIVIE — Sistema Integral de Auditoría, Inventario y Soporte TI 24/7

Sistema empresarial de auditoría, inventario, agente nativo de escritorio (**STIVIE**) y soporte técnico remoto en tiempo real. Desplegado globalmente 24/7 sobre **Cloudflare Pages + Pages Functions + Cloudflare D1 (SQLite Cloud)**.

- **Dominio Público 24/7:** https://tay-audit.pages.dev
- **Asistente Web STIVIE:** https://tay-audit.pages.dev/stivie
- **Actualizar despliegue en la nube:** `npm run deploy`

---

## 🚀 Inicio Rápido

### 1. Iniciar el Sistema Completo
Simplemente haz doble clic en:
```cmd
start-tay-audit.bat
```
o ejecuta en tu terminal:
```bash
npm start
```
Esto iniciará simultáneamente:
- **Panel Web Frontend**: `http://localhost:5173` (o `http://<TU_IP_LOCAL>:5173` desde tu celular en la misma red Wi-Fi).
- **Servidor Backend API**: `http://localhost:3001`
- **Base de Datos SQLite Persistente 24/7**: `tay_audit.db` (en la raíz del proyecto, nunca se borra).

---

## 📡 1. Agente de Recolección Automática (Batch / PowerShell)
Para levantar las especificaciones de cualquier computadora o laptop de la empresa sin llenar nada manualmente:

1. Ejecuta el archivo:
   ```cmd
   scripts\tay-audit-agent.bat
   ```
2. O ejecuta este comando directo en PowerShell (como Administrador):
   ```powershell
   powershell -NoProfile -ExecutionPolicy Bypass -File "scripts\tay-audit-agent.ps1"
   ```
El agente recolecta automáticamente:
- **Hostname** (Identificador clave)
- **Memoria RAM**
- **Sistema Operativo y Arquitectura**
- **Procesador (CPU)**
- **Discos y Almacenamiento**
- **Dirección IP y Dirección MAC**
- **Número de Serie de BIOS y Fabricante**
- **Usuario Asignado**

Los datos se envían inmediatamente mediante la API REST y aparecen en el panel en **tiempo real** con estado **ONLINE**.

---

## 📱 2. Auditoría Móvil & Escáner con Cámara
- Abre `http://<IP_DE_TU_PC>:5173` desde el navegador de tu celular (Chrome o Safari).
- Pulsa el botón **"Escanear QR / Barra"** o el botón flotante inferior.
- Permite el acceso a la cámara y apunta hacia el código QR o código de barras de cualquier equipo:
  - Si el equipo ya existe en el inventario: Se abrirá su panel de control y ficha técnica.
  - Si es un equipo nuevo: Abrirá el formulario de **Auditoría Manual** con el código ya completado.

---

## 🖥️ 3. Panel de Control & Acciones de Soporte Técnico Remoto
Al hacer clic sobre cualquier equipo de la lista:
- **Si el equipo es PC, Laptop o Servidor**: Se habilitan los botones de control administrativo forzado:
  - 🖥️ **Duplicar Pantalla**: Genera y descarga un archivo `.rdp` optimizado con sesión administrativa para conectarte de inmediato a la pantalla del equipo.
  - 🔄 **Reiniciar Equipo**: Ejecuta instrucción forzada de reinicio (`Restart-Computer -Force`).
  - 🛑 **Apagar Equipo**: Ejecuta instrucción forzada de apagado (`Stop-Computer -Force`).
- **Si el equipo es Impresora o Switch de Red**: La interfaz oculta estas acciones y muestra una nota informativa indicando que es un periférico, tal como se especificó.
- 🏷️ **Etiqueta QR Imprimible**: Genera e imprime una etiqueta física con código QR, Hostname, Serial e IP para pegar en el chasis del equipo.

---

## 📊 4. Exportación a Excel Multicategoría
Haz clic en el botón verde **"Exportar Excel"** en la barra superior. El sistema descargará un archivo `.xlsx` organizado con hojas independientes:
1. **Hoja CASE**: Computadoras de escritorio, servidores y estaciones de trabajo.
2. **Hoja LAPTOPS**: Equipos portátiles de usuarios finales.
3. **Hoja MONITOR**: Monitores dedicados o detectados desde las PCs.
4. **Hoja TECLADO / AUDÍFONOS / MOUSE**: Periféricos de entrada y audio.
5. **Hoja IMPRESORAS**: Impresoras de red, multifuncionales y térmicas.
6. **Hoja PROYECTORES**: Proyectores con óptica, lúmenes, lámpara/repuesto, IP y sala asignada.
7. **Hoja COMPONENTES HW**: CPU, RAM, discos, GPU, fuentes y repuestos (cuando existen).

---

## 🎥 4.1 Proyectores (Videoproyectores)
El selector **"¿Qué tipo de bien vas a inventariar?"** incluye la categoría **Proyector**. Al elegirla, el formulario se adapta y habilita sus apartados propios:
- **Identificación**: código patrimonial/barras, número de serie, marca, modelo y estado.
- **Óptica y conectividad**: tecnología (3LCD/DLP/Láser/LED), resolución nativa, brillo en lúmenes ANSI, relación de tiro, fuente de luz, vida útil y entradas de video.
- **Suministros**: lámpara de repuesto compatible (o "sin lámpara" en equipos LED/láser).
- **Ubicación y red**: sala/aula, área responsable, custodio, IP y MAC opcionales.
- **Catálogo de sugerencias**: Epson EB-2247U / PowerLite E20, BenQ MX560, Optoma EH412, ViewSonic PA503W y LG CineBeam PF510Q, que autocompletan toda la ficha técnica.
- Los proyectores se contabilizan en el inventario, en la barra de categorías (filtro **Proyectores**) y en la ficha técnica con sus datos ópticos.

---

## 📱 4.2 Control Remoto Táctil (Móviles / Tablets)
Al abrir `?view=remote&session=<id>` desde un teléfono o tablet, el visor detecta la pantalla táctil y muestra un **botón flotante circular** en la esquina inferior derecha (se expande solo al tocarlo y se oculta a los 8 s para no tapar la pantalla):
- **Touchpad (predeterminado)**: arrastra para mover el cursor remoto de forma relativa, toca para clic izquierdo, **doble toque para abrir iconos/carpetas**, dos dedos para scroll, toque con dos dedos para clic derecho y **pulsación larga** para mantener pulsado y arrastrar ventanas.
- **Directo**: toca exactamente la posición del escritorio remoto y arrastra para seleccionar o mover; el doble toque fija el segundo clic al punto del primero para que Windows lo reconozca como doble clic.
- **Teclado**: escribe con el teclado del celular (incluye ñ, tildes y símbolos) y usa atajos como Alt+Tab, Ctrl+C/V/Z/A, Win+D, Alt+F4, F5, Esc, Tab, flechas, etc. Los modificadores Ctrl/Alt/Shift/Win se aplican solo a la siguiente tecla.
- **Controles del botón flotante**: cambiar Touchpad/Directo, clic derecho, bloqueo de scroll, teclado y pantalla completa; se bloquea el zoom/scroll del navegador y se mantiene la pantalla encendida durante la sesión.

El envío de acentos y caracteres especiales requiere **STIVIE actualizado** en el equipo remoto (botón *Actualizar STIVIE Remoto* en la ficha del equipo). Con versiones antiguas el teclado funciona en modo ASCII.

### Optimización de latencia
- STIVIE mantiene **un solo cuadro en vuelo**: espera el ACK del visor antes de enviar el siguiente y descarta los cuadros atrasados para que nunca se acumule cola.
- El visor confirma cada cuadro al recibirlo, decodifica **solo el más reciente** y lo pinta una vez por frame de pantalla (`requestAnimationFrame`).
- Con WebSocket activo, el sondeo HTTP pide solo estado (`noFrame=1`) cada 2.5 s; si el WS cae, vuelve a 80 ms para no perder fluidez.
- Los clics y teclas se envían por HTTP **de inmediato** cuando no hay WS; únicamente los movimientos se agrupan (20 ms).
- **Latencia en vivo**: ping/pong cada 2.5 s con RTT real mostrado en el panel táctil y en el tooltip del indicador en vivo (verde <120 ms, ámbar <220 ms, rojo >220 ms).
- **Cursor local**: en modo Touchpad se dibuja un anillo en la posición estimada del cursor mientras arrastras, para feedback inmediato antes de que llegue el cuadro remoto.
- **Despedida de STIVIE**: al finalizar la asistencia, el agente muestra una frase ingeniosa (aleatoria) durante 6 segundos y luego se vuelve a esconder en el borde lateral derecho.
- La calidad y resolución del JPEG no cambian: se conserva 1920 px de ancho y los cuadros nítidos (calidad 95) al quedar inactiva la pantalla.

### Estaciones interactivas (Consola Remota)
- La lista está ordenada **alfabéticamente de forma estable**: las estaciones no cambian de lugar cuando envían señal o se reconectan.
- Cada estación muestra su **última señal** en formato corto (`ahora`, `12 s`, `5 min`, `14 d`); el encabezado indica cuántas están en línea y el tooltip muestra la fecha/hora exacta.
- La **estación seleccionada se guarda** en el navegador y se conserva al recargar o al refrescar la lista.
- Si una PC pasa de desconectada a conectada, aparece un **aviso flotante** con su nombre y hora de reconexión, sin mover ninguna estación.

---

## 🌐 5. Acceso Seguro Externo 24/7 (Sin Servicios de Pago ni Abrir Puertos)
Consulta la guía completa en [EXTERNAL_ACCESS.md](file:///c:/Users/Arianny/Downloads/PROYECTOS/DEV/docs/EXTERNAL_ACCESS.md):
- **Cloudflare Tunnel (`cloudflared`)**: Ejecuta `scripts\start-external-tunnel.bat` para obtener un enlace HTTPS mundial cifrado y seguro.
- **Tailscale**: Crea una red VPN privada P2P para acceder desde cualquier celular en redes 4G/5G.

---

## 🔁 6. Despliegue Automático (CI/CD)
El proyecto **`tay-audit`** de Cloudflare Pages está enlazado a este repositorio (rama `main`):
- **Build command**: `npm ci && npm run build`
- **Output directory**: `dist`
- **Root directory**: vacío (raíz del repo)

Cada `git push` a `main` dispara una compilación en Cloudflare que instala dependencias, compila la web con Vite, empaqueta las **Pages Functions** (por eso `exceljs` debe estar en `dependencies` y en `package-lock.json`) y publica en https://tay-audit.pages.dev.

Notas de mantenimiento:
- Si cambias dependencias, ejecuta `npm install` y sube también `package-lock.json`; `npm ci` falla si el lock está desincronizado.
- Si un build falla, revisa los logs en *Cloudflare Dashboard → Workers & Pages → tay-audit → Deployments* y usa **Retry** tras corregir.
- El **APK nativo** (Capacitor) no se compila en Pages: se regenera con `npm run deploy` en local (requiere JDK 17/21 y Android SDK) y queda publicado en `/TayAudit.apk` con su `version.json` para el OTA.
