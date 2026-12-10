import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  Monitor,
  MousePointer2,
  Eye,
  Maximize2,
  Minimize2,
  PowerOff,
  ShieldAlert,
  ShieldCheck,
  Loader2,
  XCircle,
  RefreshCw
} from 'lucide-react';
import { api } from '../services/api';
import { UpnBrandLogo } from './Navbar';

interface RemoteViewerProps {
  sessionId: string;
}

const RELAY_WS_URL = 'wss://tay-audit-relay.slipknot211.workers.dev';

export const RemoteViewer: React.FC<RemoteViewerProps> = ({ sessionId }) => {
  const [activeSessionId, setActiveSessionId] = useState<string>(sessionId);
  const [status, setStatus] = useState<'pending' | 'authorized' | 'rejected' | 'ended' | 'error'>('pending');
  const [hostname, setHostname] = useState<string>('Equipo Remoto');
  const [requestedBy, setRequestedBy] = useState<string>('Soporte TI');
  const [frameData, setFrameData] = useState<string | null>(null);
  const [screenSize, setScreenSize] = useState<{ w: number; h: number }>({ w: 1920, h: 1080 });
  const [controlEnabled, setControlEnabled] = useState<boolean>(true);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [nativeScale, setNativeScale] = useState<boolean>(false);
  const [fps, setFps] = useState<number>(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [waitSeconds, setWaitSeconds] = useState<number>(0);
  const [actionInfo, setActionInfo] = useState<string | null>(null);
  const [updatingRemoteAgent, setUpdatingRemoteAgent] = useState<boolean>(false);

  const lastSeqRef = useRef<number>(-1);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputQueueRef = useRef<Array<Record<string, any>>>([]);
  const lastMoveSentRef = useRef<number>(0);
  const frameCounterRef = useRef<number>(0);
  const wsRef = useRef<WebSocket | null>(null);
  const wsConnectedRef = useRef<boolean>(false);
  const wsActiveFramesRef = useRef<boolean>(false);
  const pendingBlobRef = useRef<Blob | null>(null);
  const decodingRef = useRef<boolean>(false);
  const [hasFirstFrame, setHasFirstFrame] = useState<boolean>(false);
  const [transportMode, setTransportMode] = useState<'WS' | 'HTTP'>('HTTP');

  const drawDataUrlToCanvas = useCallback((dataUrl: string) => {
    const img = new Image();
    img.onload = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      if (canvas.width !== img.naturalWidth || canvas.height !== img.naturalHeight) {
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
      }
      const ctx = canvas.getContext('2d', { alpha: false });
      if (ctx) {
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0);
      }
      setHasFirstFrame(true);
    };
    img.src = dataUrl;
  }, []);

  const processPendingBlobs = useCallback(async () => {
    if (decodingRef.current) return;
    decodingRef.current = true;
    try {
      while (pendingBlobRef.current) {
        const blob = pendingBlobRef.current;
        pendingBlobRef.current = null;
        const bmp = await createImageBitmap(blob);
        const canvas = canvasRef.current;
        if (canvas) {
          if (canvas.width !== bmp.width || canvas.height !== bmp.height) {
            canvas.width = bmp.width;
            canvas.height = bmp.height;
          }
          const ctx = canvas.getContext('2d', { alpha: false });
          if (ctx) {
            ctx.imageSmoothingEnabled = true;
            ctx.imageSmoothingQuality = 'high';
            ctx.drawImage(bmp, 0, 0);
          }
        }
        bmp.close();
        frameCounterRef.current += 1;
        setHasFirstFrame(true);
      }
    } catch {
    } finally {
      decodingRef.current = false;
    }
  }, []);

  // Medidor de FPS cada segundo + contador de espera
  useEffect(() => {
    const t = setInterval(() => {
      setFps(frameCounterRef.current);
      frameCounterRef.current = 0;
      setWaitSeconds(prev => prev + 1);
    }, 1000);
    return () => clearInterval(t);
  }, []);

  // Bucle de polling de estado y frames en vivo
  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const poll = async () => {
      if (!active) return;
      let nextDelay = 1000;
      try {
        const res = await api.getRemoteSessionFrame(activeSessionId, lastSeqRef.current);
        if (!active) return;
        setHostname(res.hostname || 'Equipo Remoto');
        setRequestedBy(res.requestedBy || 'Soporte TI');
        setStatus(res.status);
        if (res.screenWidth > 0 && res.screenHeight > 0) {
          setScreenSize({ w: res.screenWidth, h: res.screenHeight });
        }
        if (res.frameData && res.frameSeq !== lastSeqRef.current) {
          lastSeqRef.current = res.frameSeq;
          if (!wsActiveFramesRef.current) {
            setFrameData(res.frameData);
            drawDataUrlToCanvas(res.frameData);
            frameCounterRef.current += 1;
          }
        }
        if (res.status === 'authorized') {
          nextDelay = wsActiveFramesRef.current ? 1500 : 80;
        } else if (res.status === 'rejected' || res.status === 'ended') {
          return;
        } else {
          nextDelay = 1000;
        }
      } catch (err: any) {
        if (!active) return;
        setErrorMsg(err?.message || 'No se pudo conectar con la sesión');
        setStatus('error');
        return;
      }
      if (active) {
        timer = setTimeout(poll, nextDelay);
      }
    };

    poll();
    return () => {
      active = false;
      if (timer) clearTimeout(timer);
    };
  }, [activeSessionId]);

  // Conexión WebSocket directa de baja latencia (tipo RustDesk/AnyDesk)
  useEffect(() => {
    if (status !== 'authorized') return;
    let closed = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    const connectWs = () => {
      if (closed) return;
      try {
        const ws = new WebSocket(`${RELAY_WS_URL}/?session=${encodeURIComponent(activeSessionId)}&role=viewer`);
        ws.binaryType = 'blob';
        wsRef.current = ws;

        ws.onopen = () => {
          wsConnectedRef.current = true;
        };

        ws.onmessage = (event) => {
          if (event.data instanceof Blob) {
            wsActiveFramesRef.current = true;
            setTransportMode('WS');
            pendingBlobRef.current = event.data;
            processPendingBlobs();
            return;
          }
          if (typeof event.data === 'string') {
            if (event.data.startsWith('data:image/')) {
              wsActiveFramesRef.current = true;
              setTransportMode('WS');
              drawDataUrlToCanvas(event.data);
              frameCounterRef.current += 1;
            } else if (event.data.includes('"host_ready"')) {
              try {
                const parsed = JSON.parse(event.data);
                if (parsed.w > 0 && parsed.h > 0) setScreenSize({ w: parsed.w, h: parsed.h });
              } catch {}
            } else if (event.data.includes('"host_disconnected"')) {
              wsConnectedRef.current = false;
              wsActiveFramesRef.current = false;
              setTransportMode('HTTP');
            }
          }
        };

        ws.onclose = () => {
          wsConnectedRef.current = false;
          wsActiveFramesRef.current = false;
          setTransportMode('HTTP');
          if (wsRef.current === ws) wsRef.current = null;
          if (!closed) {
            reconnectTimer = setTimeout(connectWs, 1200);
          }
        };

        ws.onerror = () => {
          wsConnectedRef.current = false;
          wsActiveFramesRef.current = false;
          setTransportMode('HTTP');
        };
      } catch {
        wsConnectedRef.current = false;
      }
    };

    connectWs();
    return () => {
      closed = true;
      wsConnectedRef.current = false;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (wsRef.current) {
        try { wsRef.current.close(); } catch {}
        wsRef.current = null;
      }
      pendingBlobRef.current = null;
    };
  }, [activeSessionId, status, processPendingBlobs, drawDataUrlToCanvas]);

  const sendInputEvent = useCallback((evt: Record<string, any>) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      try {
        ws.send(JSON.stringify({ inputs: [evt] }));
        return;
      } catch {}
    }
    inputQueueRef.current.push(evt);
  }, []);

  // Fallback HTTP para envío en lotes si WebSocket no está abierto
  useEffect(() => {
    if (status !== 'authorized') return;
    const t = setInterval(() => {
      if (inputQueueRef.current.length === 0) return;
      const batch = inputQueueRef.current.splice(0, 30);
      api.sendRemoteSessionInput(activeSessionId, batch).catch(() => {});
    }, 45);
    return () => clearInterval(t);
  }, [activeSessionId, status]);

  const getNormalizedCoords = useCallback((e: React.MouseEvent<HTMLElement>) => {
    const el = canvasRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;

    const natW = el.width || screenSize.w;
    const natH = el.height || screenSize.h;
    let renderLeft = rect.left;
    let renderTop = rect.top;
    let renderWidth = rect.width;
    let renderHeight = rect.height;

    if (natW > 0 && natH > 0) {
      const boxRatio = rect.width / rect.height;
      const imgRatio = natW / natH;
      if (boxRatio > imgRatio) {
        renderWidth = rect.height * imgRatio;
        renderLeft = rect.left + (rect.width - renderWidth) / 2;
      } else {
        renderHeight = rect.width / imgRatio;
        renderTop = rect.top + (rect.height - renderHeight) / 2;
      }
    }

    const x = Math.max(0, Math.min(1, (e.clientX - renderLeft) / renderWidth));
    const y = Math.max(0, Math.min(1, (e.clientY - renderTop) / renderHeight));
    return { x: Number(x.toFixed(4)), y: Number(y.toFixed(4)) };
  }, [screenSize.w, screenSize.h]);

  const handleMouseMove = (e: React.MouseEvent<HTMLElement>) => {
    if (!controlEnabled || status !== 'authorized') return;
    const now = Date.now();
    const minInterval = wsConnectedRef.current ? 16 : 45;
    if (now - lastMoveSentRef.current < minInterval) return;
    lastMoveSentRef.current = now;
    const coords = getNormalizedCoords(e);
    if (coords) {
      sendInputEvent({ t: 'mm', x: coords.x, y: coords.y });
    }
  };

  const handleMouseDown = (e: React.MouseEvent<HTMLElement>) => {
    if (!controlEnabled || status !== 'authorized') return;
    e.preventDefault();
    const coords = getNormalizedCoords(e);
    if (!coords) return;
    const btn = e.button === 2 ? 'r' : e.button === 1 ? 'm' : 'l';
    sendInputEvent({ t: 'md', x: coords.x, y: coords.y, b: btn });
  };

  const handleMouseUp = (e: React.MouseEvent<HTMLElement>) => {
    if (!controlEnabled || status !== 'authorized') return;
    e.preventDefault();
    const coords = getNormalizedCoords(e);
    if (!coords) return;
    const btn = e.button === 2 ? 'r' : e.button === 1 ? 'm' : 'l';
    sendInputEvent({ t: 'mu', x: coords.x, y: coords.y, b: btn });
  };

  const handleWheel = (e: React.WheelEvent<HTMLElement>) => {
    if (!controlEnabled || status !== 'authorized') return;
    const delta = e.deltaY < 0 ? 120 : -120;
    sendInputEvent({ t: 'wh', d: delta });
  };

  // Captura de teclado cuando el control remoto está activo
  useEffect(() => {
    if (!controlEnabled || status !== 'authorized') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F11' || (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'i')) return;
      e.preventDefault();
      sendInputEvent({ t: 'kd', vk: e.keyCode || e.which });
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'F11' || (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'i')) return;
      e.preventDefault();
      sendInputEvent({ t: 'ku', vk: e.keyCode || e.which });
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [controlEnabled, status, sendInputEvent]);

  const handleEndSession = async () => {
    try {
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: 'end' }));
      }
      await api.endRemoteSession(activeSessionId);
    } catch {}
    setStatus('ended');
  };

  const handleUpdateAndRetry = async () => {
    if (!hostname || updatingRemoteAgent) return;
    setUpdatingRemoteAgent(true);
    setActionInfo('Enviando actualización automática de STIVIE y reintentando solicitud...');
    try {
      await api.triggerRemoteAction(hostname, 'update_stivie', true);
      setTimeout(async () => {
        try {
          const next = await api.createRemoteSession(hostname, requestedBy);
          lastSeqRef.current = -1;
          setWaitSeconds(0);
          setActiveSessionId(next.sessionId);
          setActionInfo('¡Actualización enviada! Reintentando aviso en STIVIE...');
          const url = new URL(window.location.href);
          url.searchParams.set('session', next.sessionId);
          window.history.replaceState({}, '', url.toString());
        } catch (err: any) {
          setActionInfo(err?.message || 'Error al reintentar conexión');
        } finally {
          setUpdatingRemoteAgent(false);
        }
      }, 4500);
    } catch (err: any) {
      setActionInfo(err?.message || 'No se pudo enviar la actualización remota');
      setUpdatingRemoteAgent(false);
    }
  };

  const toggleFullscreen = () => {
    const el = containerRef.current;
    if (!el) return;
    if (!document.fullscreenElement) {
      el.requestFullscreen?.().then(() => setIsFullscreen(true)).catch(() => {});
    } else {
      document.exitFullscreen?.().then(() => setIsFullscreen(false)).catch(() => {});
    }
  };

  return (
    <div
      ref={containerRef}
      style={{
        minHeight: '100dvh',
        width: '100vw',
        backgroundColor: 'var(--bg-canvas)',
        color: 'var(--text-primary)',
        display: 'flex',
        flexDirection: 'column',
        fontFamily: "'Plus Jakarta Sans', system-ui, sans-serif",
        userSelect: 'none'
      }}
    >
      {/* Barra Superior de Sesión Remota (Respeta Modo Claro / Oscuro) */}
      <header style={{
        height: '46px',
        padding: '0 14px',
        backgroundColor: 'var(--bg-acrylic)',
        backdropFilter: 'blur(18px)',
        WebkitBackdropFilter: 'blur(18px)',
        borderBottom: '1px solid var(--border-acrylic)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '12px',
        flexShrink: 0
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0 }}>
          <div style={{
            width: '34px',
            height: '34px',
            borderRadius: '9px',
            backgroundColor: 'var(--accent-primary, #ffb800)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0
          }}>
            <UpnBrandLogo size={18} color="var(--accent-contrast, #09090b)" />
          </div>
          <div style={{ minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <span style={{ fontWeight: 800, fontSize: '0.95rem', color: 'var(--text-primary)', fontFamily: "'Space Grotesk', sans-serif" }}>
                Asistencia Remota • {hostname}
              </span>
              {status === 'authorized' && (
                <span
                  title={`En vivo • ${screenSize.w}×${screenSize.h} • ${fps} FPS • ${transportMode}`}
                  style={{
                    width: '9px',
                    height: '9px',
                    borderRadius: '50%',
                    backgroundColor: '#10b981',
                    boxShadow: '0 0 8px rgba(16, 185, 129, 0.75)',
                    display: 'inline-block',
                    flexShrink: 0
                  }}
                />
              )}
              {status === 'pending' && (
                <span style={{
                  fontSize: '0.68rem',
                  fontWeight: 800,
                  padding: '2px 8px',
                  borderRadius: '999px',
                  backgroundColor: 'rgba(245, 158, 11, 0.16)',
                  color: 'var(--accent-primary, #ffb800)',
                  border: '1px solid var(--accent-primary, #ffb800)'
                }}>
                  ESPERANDO AUTORIZACIÓN
                </span>
              )}
            </div>
            <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)' }}>
              {status === 'authorized'
                ? (requestedBy && requestedBy !== 'Soporte TI'
                    ? `Asistente de Operaciones / Soporte (${requestedBy}) se ha conectado`
                    : 'Asistente de Operaciones / Soporte se ha conectado')
                : status === 'pending'
                  ? 'Asistente de Operaciones / Soporte solicitando conexión...'
                  : 'Sesión de Asistencia Remota'}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          {status === 'authorized' && (
            <>
              <button
                type="button"
                onClick={() => setControlEnabled(prev => !prev)}
                className="btn-flat"
                style={{
                  padding: '6px 12px',
                  fontSize: '0.76rem',
                  fontWeight: 700,
                  borderRadius: '8px',
                  backgroundColor: controlEnabled ? 'rgba(245, 158, 11, 0.16)' : 'var(--bg-canvas-subtle)',
                  borderColor: controlEnabled ? 'var(--accent-primary)' : 'var(--border-acrylic)',
                  color: controlEnabled ? 'var(--accent-primary)' : 'var(--text-secondary)'
                }}
              >
                {controlEnabled ? <MousePointer2 size={14} /> : <Eye size={14} />}
                <span>{controlEnabled ? 'Control Activo' : 'Solo Ver'}</span>
              </button>

              <button
                type="button"
                onClick={() => setNativeScale(prev => !prev)}
                className="btn-flat"
                style={{
                  padding: '6px 10px',
                  fontSize: '0.74rem',
                  fontWeight: 700,
                  borderRadius: '8px',
                  backgroundColor: nativeScale ? 'rgba(56, 189, 248, 0.16)' : 'var(--bg-canvas-subtle)',
                  borderColor: nativeScale ? '#38bdf8' : 'var(--border-acrylic)',
                  color: nativeScale ? '#38bdf8' : 'var(--text-secondary)'
                }}
                title={nativeScale ? 'Ajustar a la ventana' : 'Ver en tamaño real 1:1 sin reescalar'}
              >
                <span>{nativeScale ? '1:1 Real' : 'Ajustar'}</span>
              </button>

              <button
                type="button"
                onClick={toggleFullscreen}
                className="btn-flat"
                style={{ padding: '6px 10px', borderRadius: '8px' }}
                title="Pantalla Completa"
              >
                {isFullscreen ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
              </button>
            </>
          )}

          {status !== 'ended' && status !== 'rejected' && (
            <button
              type="button"
              onClick={handleEndSession}
              className="btn-flat btn-danger"
              style={{ padding: '6px 12px', fontSize: '0.76rem', fontWeight: 800, borderRadius: '8px' }}
            >
              <PowerOff size={14} />
              <span>Finalizar</span>
            </button>
          )}
        </div>
      </header>

      {/* Área Principal del Visor */}
      <main style={{
        flex: 1,
        display: 'flex',
        alignItems: nativeScale && status === 'authorized' ? 'flex-start' : 'center',
        justifyContent: nativeScale && status === 'authorized' ? 'flex-start' : 'center',
        padding: status === 'authorized' ? '0px' : '24px',
        overflow: nativeScale && status === 'authorized' ? 'auto' : 'hidden',
        position: 'relative'
      }}>
        {status === 'pending' && (
          <div className="acrylic-card" style={{
            maxWidth: '490px',
            width: '100%',
            padding: '28px',
            borderRadius: '18px',
            backgroundColor: 'var(--bg-acrylic-card)',
            border: '1.5px solid var(--accent-primary, #ffb800)',
            textAlign: 'center',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: '14px',
            boxShadow: '0 20px 50px rgba(0, 0, 0, 0.25)'
          }}>
            <div style={{
              width: '54px',
              height: '54px',
              borderRadius: '14px',
              backgroundColor: 'rgba(245, 158, 11, 0.14)',
              color: 'var(--accent-primary, #ffb800)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}>
              <Loader2 size={28} className="animate-spin" />
            </div>
            <h2 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 800, color: 'var(--text-primary)' }}>
              Esperando autorización en {hostname}
            </h2>
            <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--text-secondary)', lineHeight: 1.55 }}>
              <strong style={{ color: 'var(--text-primary)' }}>STIVIE</strong> se desplegará en la pantalla del usuario informando que{' '}
              <strong style={{ color: 'var(--text-primary)' }}>{requestedBy}</strong> solicita conectarse remotamente.
              <br />
              Apenas el usuario pulse <strong style={{ color: 'var(--accent-primary)' }}>Autorizar Conexión</strong>, verás su pantalla en vivo aquí.
            </p>

            {waitSeconds >= 6 && (
              <div style={{
                marginTop: '6px',
                paddingTop: '12px',
                borderTop: '1px solid var(--border-acrylic)',
                width: '100%',
                display: 'flex',
                flexDirection: 'column',
                gap: '8px',
                alignItems: 'center'
              }}>
                <span style={{ fontSize: '0.74rem', color: 'var(--text-secondary)' }}>
                  ¿No aparece la ventana en <strong style={{ color: 'var(--text-primary)', fontWeight: 800 }}>{hostname}</strong>? Puede tener una versión anterior de STIVIE.
                </span>
                <button
                  type="button"
                  disabled={updatingRemoteAgent}
                  onClick={handleUpdateAndRetry}
                  className="btn-flat btn-primary"
                  style={{ padding: '8px 14px', fontSize: '0.78rem', fontWeight: 800 }}
                >
                  <RefreshCw size={14} className={updatingRemoteAgent ? 'animate-spin' : ''} />
                  <span>{updatingRemoteAgent ? 'Actualizando STIVIE...' : `Actualizar STIVIE en ${hostname} y Reintentar`}</span>
                </button>
                {actionInfo && (
                  <span style={{ fontSize: '0.74rem', color: 'var(--accent-primary)', fontWeight: 700 }}>
                    {actionInfo}
                  </span>
                )}
              </div>
            )}
          </div>
        )}

        {status === 'rejected' && (
          <div className="acrylic-card" style={{
            maxWidth: '420px',
            padding: '26px',
            borderRadius: '16px',
            backgroundColor: 'var(--bg-acrylic-card)',
            border: '1.5px solid #ef4444',
            textAlign: 'center',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: '12px'
          }}>
            <ShieldAlert size={36} color="#ef4444" />
            <h2 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 800, color: 'var(--text-primary)' }}>
              Conexión rechazada por el usuario
            </h2>
            <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
              El usuario en <strong style={{ color: 'var(--text-primary)' }}>{hostname}</strong> rechazó la solicitud de asistencia remota en STIVIE.
            </p>
            <button type="button" onClick={() => window.close()} className="btn-flat btn-primary">
              Cerrar Pestaña
            </button>
          </div>
        )}

        {(status === 'ended' || status === 'error') && (
          <div className="acrylic-card" style={{
            maxWidth: '420px',
            padding: '26px',
            borderRadius: '16px',
            backgroundColor: 'var(--bg-acrylic-card)',
            border: '1.5px solid var(--border-acrylic)',
            textAlign: 'center',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: '12px'
          }}>
            {status === 'error' ? <XCircle size={36} color="#ef4444" /> : <ShieldCheck size={36} color="#10b981" />}
            <h2 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 800, color: 'var(--text-primary)' }}>
              {status === 'error' ? 'Error de conexión' : 'Sesión Remota Finalizada'}
            </h2>
            <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
              {errorMsg || (
                <>
                  La conexión remota con <strong style={{ color: 'var(--text-primary)', fontWeight: 800 }}>{hostname}</strong> ha terminado de forma segura.
                </>
              )}
            </p>
            <button type="button" onClick={() => window.close()} className="btn-flat btn-primary">
              Cerrar Pestaña
            </button>
          </div>
        )}

        {status === 'authorized' && (
          <>
            <canvas
              ref={canvasRef}
              onMouseMove={handleMouseMove}
              onMouseDown={handleMouseDown}
              onMouseUp={handleMouseUp}
              onWheel={handleWheel}
              onContextMenu={(e) => e.preventDefault()}
              style={{
                display: hasFirstFrame || frameData ? 'block' : 'none',
                width: nativeScale ? 'auto' : '100%',
                height: nativeScale ? 'auto' : 'calc(100dvh - 46px)',
                maxWidth: nativeScale ? 'none' : '100%',
                maxHeight: nativeScale ? 'none' : 'calc(100dvh - 46px)',
                objectFit: nativeScale ? 'initial' : 'contain',
                borderRadius: '0px',
                border: 'none',
                boxSizing: 'border-box',
                cursor: 'default'
              }}
            />
            {!hasFirstFrame && !frameData && (
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '10px', color: 'var(--text-secondary)' }}>
                <Monitor size={36} color="var(--accent-primary)" />
                <span style={{ fontSize: '0.86rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                  ¡Autorizado! Recibiendo primer cuadro de pantalla de <strong style={{ fontWeight: 800 }}>{hostname}</strong>...
                </span>
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
};
