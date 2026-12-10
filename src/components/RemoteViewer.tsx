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
  XCircle
} from 'lucide-react';
import { api } from '../services/api';
import { UpnBrandLogo } from './Navbar';

interface RemoteViewerProps {
  sessionId: string;
}

export const RemoteViewer: React.FC<RemoteViewerProps> = ({ sessionId }) => {
  const [status, setStatus] = useState<'pending' | 'authorized' | 'rejected' | 'ended' | 'error'>('pending');
  const [hostname, setHostname] = useState<string>('Equipo Remoto');
  const [requestedBy, setRequestedBy] = useState<string>('Soporte TI');
  const [frameData, setFrameData] = useState<string | null>(null);
  const [screenSize, setScreenSize] = useState<{ w: number; h: number }>({ w: 1920, h: 1080 });
  const [controlEnabled, setControlEnabled] = useState<boolean>(true);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [fps, setFps] = useState<number>(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const lastSeqRef = useRef<number>(-1);
  const imgRef = useRef<HTMLImageElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputQueueRef = useRef<Array<Record<string, any>>>([]);
  const lastMoveSentRef = useRef<number>(0);
  const frameCounterRef = useRef<number>(0);

  // Medidor de FPS cada segundo
  useEffect(() => {
    const t = setInterval(() => {
      setFps(frameCounterRef.current);
      frameCounterRef.current = 0;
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
        const res = await api.getRemoteSessionFrame(sessionId, lastSeqRef.current);
        if (!active) return;
        setHostname(res.hostname || 'Equipo Remoto');
        setRequestedBy(res.requestedBy || 'Soporte TI');
        setStatus(res.status);
        if (res.screenWidth > 0 && res.screenHeight > 0) {
          setScreenSize({ w: res.screenWidth, h: res.screenHeight });
        }
        if (res.frameData && res.frameSeq !== lastSeqRef.current) {
          lastSeqRef.current = res.frameSeq;
          setFrameData(res.frameData);
          frameCounterRef.current += 1;
        }
        if (res.status === 'authorized') {
          nextDelay = 200;
        } else if (res.status === 'rejected' || res.status === 'ended') {
          return;
        } else {
          nextDelay = 1100;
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
  }, [sessionId]);

  // Envío en lotes de eventos de mouse y teclado cada 90ms
  useEffect(() => {
    if (status !== 'authorized') return;
    const t = setInterval(() => {
      if (inputQueueRef.current.length === 0) return;
      const batch = inputQueueRef.current.splice(0, 30);
      api.sendRemoteSessionInput(sessionId, batch).catch(() => {});
    }, 90);
    return () => clearInterval(t);
  }, [sessionId, status]);

  const getNormalizedCoords = useCallback((e: React.MouseEvent<HTMLImageElement>) => {
    const img = imgRef.current;
    if (!img) return null;
    const rect = img.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const x = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const y = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    return { x: Number(x.toFixed(4)), y: Number(y.toFixed(4)) };
  }, []);

  const handleMouseMove = (e: React.MouseEvent<HTMLImageElement>) => {
    if (!controlEnabled || status !== 'authorized') return;
    const now = Date.now();
    if (now - lastMoveSentRef.current < 85) return;
    lastMoveSentRef.current = now;
    const coords = getNormalizedCoords(e);
    if (coords) {
      inputQueueRef.current.push({ t: 'mm', x: coords.x, y: coords.y });
    }
  };

  const handleMouseDown = (e: React.MouseEvent<HTMLImageElement>) => {
    if (!controlEnabled || status !== 'authorized') return;
    e.preventDefault();
    const coords = getNormalizedCoords(e);
    if (!coords) return;
    const btn = e.button === 2 ? 'r' : e.button === 1 ? 'm' : 'l';
    inputQueueRef.current.push({ t: 'md', x: coords.x, y: coords.y, b: btn });
  };

  const handleMouseUp = (e: React.MouseEvent<HTMLImageElement>) => {
    if (!controlEnabled || status !== 'authorized') return;
    e.preventDefault();
    const coords = getNormalizedCoords(e);
    if (!coords) return;
    const btn = e.button === 2 ? 'r' : e.button === 1 ? 'm' : 'l';
    inputQueueRef.current.push({ t: 'mu', x: coords.x, y: coords.y, b: btn });
  };

  const handleWheel = (e: React.WheelEvent<HTMLImageElement>) => {
    if (!controlEnabled || status !== 'authorized') return;
    const delta = e.deltaY < 0 ? 120 : -120;
    inputQueueRef.current.push({ t: 'wh', d: delta });
  };

  // Captura de teclado cuando el control remoto está activo
  useEffect(() => {
    if (!controlEnabled || status !== 'authorized') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F11' || (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'i')) return;
      e.preventDefault();
      inputQueueRef.current.push({ t: 'kd', vk: e.keyCode || e.which });
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'F11' || (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'i')) return;
      e.preventDefault();
      inputQueueRef.current.push({ t: 'ku', vk: e.keyCode || e.which });
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [controlEnabled, status]);

  const handleEndSession = async () => {
    try {
      await api.endRemoteSession(sessionId);
    } catch {}
    setStatus('ended');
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
        backgroundColor: '#09090b',
        color: '#f4f4f5',
        display: 'flex',
        flexDirection: 'column',
        fontFamily: "'Plus Jakarta Sans', system-ui, sans-serif",
        userSelect: 'none'
      }}
    >
      {/* Barra Superior de Sesión Remota */}
      <header style={{
        height: '56px',
        padding: '0 18px',
        backgroundColor: '#0e0e11',
        borderBottom: '1px solid #27272a',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '12px',
        flexShrink: 0
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0 }}>
          <div style={{
            width: '32px',
            height: '32px',
            borderRadius: '8px',
            backgroundColor: '#ffb800',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0
          }}>
            <UpnBrandLogo size={18} color="#09090b" />
          </div>
          <div style={{ minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span style={{ fontWeight: 800, fontSize: '0.94rem', fontFamily: "'Space Grotesk', sans-serif" }}>
                Asistencia Remota • {hostname}
              </span>
              {status === 'authorized' && (
                <span style={{
                  fontSize: '0.68rem',
                  fontWeight: 800,
                  padding: '2px 8px',
                  borderRadius: '999px',
                  backgroundColor: 'rgba(16, 185, 129, 0.16)',
                  color: '#34d399',
                  border: '1px solid rgba(16, 185, 129, 0.4)'
                }}>
                  EN VIVO • {screenSize.w}×{screenSize.h} • {fps} FPS
                </span>
              )}
              {status === 'pending' && (
                <span style={{
                  fontSize: '0.68rem',
                  fontWeight: 800,
                  padding: '2px 8px',
                  borderRadius: '999px',
                  backgroundColor: 'rgba(255, 184, 0, 0.16)',
                  color: '#ffb800',
                  border: '1px solid rgba(255, 184, 0, 0.4)'
                }}>
                  ESPERANDO AUTORIZACIÓN
                </span>
              )}
            </div>
            <div style={{ fontSize: '0.7rem', color: '#a1a1aa' }}>
              Técnico: {requestedBy} • Sesión {sessionId}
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
                  backgroundColor: controlEnabled ? 'rgba(255, 184, 0, 0.16)' : '#18181b',
                  borderColor: controlEnabled ? '#ffb800' : '#3f3f46',
                  color: controlEnabled ? '#ffb800' : '#a1a1aa'
                }}
              >
                {controlEnabled ? <MousePointer2 size={14} /> : <Eye size={14} />}
                <span>{controlEnabled ? 'Control Activo' : 'Solo Ver'}</span>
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
        alignItems: 'center',
        justifyContent: 'center',
        padding: status === 'authorized' ? '8px' : '24px',
        overflow: 'hidden',
        position: 'relative'
      }}>
        {status === 'pending' && (
          <div style={{
            maxWidth: '460px',
            width: '100%',
            padding: '28px',
            borderRadius: '18px',
            backgroundColor: '#121216',
            border: '1.5px solid #ffb800',
            textAlign: 'center',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: '14px'
          }}>
            <div style={{
              width: '54px',
              height: '54px',
              borderRadius: '14px',
              backgroundColor: 'rgba(255, 184, 0, 0.14)',
              color: '#ffb800',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}>
              <Loader2 size={28} className="animate-spin" />
            </div>
            <h2 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 800 }}>
              Esperando autorización en {hostname}
            </h2>
            <p style={{ margin: 0, fontSize: '0.84rem', color: '#a1a1aa', lineHeight: 1.5 }}>
              <strong>STIVIE</strong> se acaba de desplegar en la pantalla del usuario informando que <strong>{requestedBy}</strong> solicita conectarse remotamente.
              <br />Apenas el usuario pulse <strong>Autorizar Conexión</strong>, verás su pantalla en vivo aquí.
            </p>
          </div>
        )}

        {status === 'rejected' && (
          <div style={{
            maxWidth: '420px',
            padding: '26px',
            borderRadius: '16px',
            backgroundColor: '#121216',
            border: '1.5px solid #ef4444',
            textAlign: 'center',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: '12px'
          }}>
            <ShieldAlert size={36} color="#ef4444" />
            <h2 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 800 }}>Conexión rechazada por el usuario</h2>
            <p style={{ margin: 0, fontSize: '0.82rem', color: '#a1a1aa' }}>
              El usuario en <strong>{hostname}</strong> rechazó la solicitud de asistencia remota en STIVIE.
            </p>
            <button type="button" onClick={() => window.close()} className="btn-flat btn-primary">
              Cerrar Pestaña
            </button>
          </div>
        )}

        {(status === 'ended' || status === 'error') && (
          <div style={{
            maxWidth: '420px',
            padding: '26px',
            borderRadius: '16px',
            backgroundColor: '#121216',
            border: '1.5px solid #3f3f46',
            textAlign: 'center',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: '12px'
          }}>
            {status === 'error' ? <XCircle size={36} color="#ef4444" /> : <ShieldCheck size={36} color="#10b981" />}
            <h2 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 800 }}>
              {status === 'error' ? 'Error de conexión' : 'Sesión Remota Finalizada'}
            </h2>
            <p style={{ margin: 0, fontSize: '0.82rem', color: '#a1a1aa' }}>
              {errorMsg || `La conexión remota con ${hostname} ha terminado de forma segura.`}
            </p>
            <button type="button" onClick={() => window.close()} className="btn-flat btn-primary">
              Cerrar Pestaña
            </button>
          </div>
        )}

        {status === 'authorized' && (
          frameData ? (
            <img
              ref={imgRef}
              src={frameData}
              alt={`Pantalla remota de ${hostname}`}
              draggable={false}
              onMouseMove={handleMouseMove}
              onMouseDown={handleMouseDown}
              onMouseUp={handleMouseUp}
              onWheel={handleWheel}
              onContextMenu={(e) => e.preventDefault()}
              style={{
                maxWidth: '100%',
                maxHeight: 'calc(100dvh - 76px)',
                objectFit: 'contain',
                borderRadius: '8px',
                border: '1px solid #27272a',
                boxShadow: '0 20px 60px rgba(0, 0, 0, 0.7)',
                cursor: controlEnabled ? 'crosshair' : 'default'
              }}
            />
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '10px', color: '#a1a1aa' }}>
              <Monitor size={36} color="#ffb800" />
              <span style={{ fontSize: '0.86rem', fontWeight: 700 }}>
                Autorizado! Recibiendo primer cuadro de pantalla de {hostname}...
              </span>
            </div>
          )
        )}
      </main>
    </div>
  );
};
