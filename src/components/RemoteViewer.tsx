import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  Monitor,
  MousePointer2,
  MousePointerClick,
  Eye,
  Maximize2,
  Minimize2,
  PowerOff,
  ShieldAlert,
  ShieldCheck,
  Loader2,
  XCircle,
  RefreshCw,
  Hand,
  Keyboard,
  ArrowUpDown,
  X,
  CornerDownLeft,
  Delete,
  ArrowUp,
  ArrowDown,
  ArrowLeft,
  ArrowRight
} from 'lucide-react';
import { api } from '../services/api';
import { UpnBrandLogo } from './Navbar';

interface RemoteViewerProps {
  sessionId: string;
}

const RELAY_WS_URL = 'wss://tay-audit-relay.slipknot211.workers.dev';

type TouchMode = 'touchpad' | 'direct';

const VK = {
  SHIFT: 16,
  CTRL: 17,
  ALT: 18,
  WIN: 91,
  ESC: 27,
  TAB: 9,
  ENTER: 13,
  BACK: 8,
  DEL: 46,
  LEFT: 37,
  UP: 38,
  RIGHT: 39,
  DOWN: 40,
  F4: 115,
  F5: 116,
  D: 68,
  A: 65,
  C: 67,
  V: 86,
  X: 88,
  Z: 90
} as const;

// Mapa de carácter -> código de tecla virtual de Windows (respaldo para agentes antiguos)
const CHAR_VK: Record<string, [number, boolean]> = {
  ' ': [32, false], '\n': [VK.ENTER, false], '\r': [VK.ENTER, false], '\t': [VK.TAB, false],
  '!': [49, true], '"': [222, true], '#': [51, true], '$': [52, true], '%': [53, true], '&': [55, true], "'": [222, false],
  '(': [57, true], ')': [48, true], '*': [56, true], '+': [187, true], ',': [188, false], '-': [189, false], '.': [190, false], '/': [191, false],
  ':': [186, true], ';': [186, false], '<': [188, true], '=': [187, false], '>': [190, true], '?': [191, true], '@': [50, true],
  '[': [219, false], '\\': [220, false], ']': [221, false], '^': [54, true], '_': [189, true], '`': [192, false],
  '{': [219, true], '|': [220, true], '}': [221, true], '~': [192, true]
};

const resolveCharVk = (ch: string): [number, boolean] | null => {
  if (/^[a-z]$/.test(ch)) return [ch.toUpperCase().charCodeAt(0), false];
  if (/^[A-Z]$/.test(ch)) return [ch.toUpperCase().charCodeAt(0), true];
  if (/^[0-9]$/.test(ch)) return [ch.charCodeAt(0), false];
  return CHAR_VK[ch] || null;
};

const utf8ToBase64 = (text: string): string => {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
};

const isCoarsePointerDevice = (): boolean => {
  if (typeof window === 'undefined') return false;
  try {
    return (
      window.matchMedia?.('(pointer: coarse)').matches === true ||
      'ontouchstart' in window ||
      (navigator.maxTouchPoints || 0) > 0
    );
  } catch {
    return false;
  }
};

const vibrate = (ms: number) => {
  try {
    navigator.vibrate?.(ms);
  } catch {}
};

const TouchBarButton: React.FC<{
  icon: React.ComponentType<{ size?: number }>;
  label: string;
  onClick: () => void;
  active?: boolean;
}> = ({ icon: Icon, label, onClick, active }) => (
  <button
    type="button"
    onClick={onClick}
    aria-label={label}
    style={{
      minWidth: '46px',
      height: '44px',
      padding: '0 6px',
      borderRadius: '11px',
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      gap: '2px',
      backgroundColor: active ? 'rgba(253, 186, 48, 0.24)' : 'rgba(255, 255, 255, 0.06)',
      border: active ? '1px solid #FDBA30' : '1px solid rgba(255, 255, 255, 0.09)',
      color: active ? '#FDBA30' : '#e2e8f0',
      fontSize: '0.54rem',
      fontWeight: 800,
      lineHeight: 1,
      cursor: 'pointer',
      WebkitTapHighlightColor: 'transparent',
      touchAction: 'manipulation'
    }}
  >
    <Icon size={17} />
    <span>{label}</span>
  </button>
);

const KeyboardKey: React.FC<{
  label: React.ReactNode;
  onPress: () => void;
  wide?: boolean;
  active?: boolean;
  ariaLabel?: string;
}> = ({ label, onPress, wide, active, ariaLabel }) => (
  <button
    type="button"
    onClick={onPress}
    aria-label={ariaLabel}
    style={{
      minWidth: wide ? '72px' : '44px',
      height: '38px',
      padding: '0 10px',
      borderRadius: '9px',
      backgroundColor: active ? 'rgba(253, 186, 48, 0.24)' : 'rgba(255, 255, 255, 0.07)',
      border: active ? '1px solid #FDBA30' : '1px solid rgba(255, 255, 255, 0.1)',
      color: active ? '#FDBA30' : '#e2e8f0',
      fontSize: '0.72rem',
      fontWeight: 800,
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
      gap: '4px',
      cursor: 'pointer',
      WebkitTapHighlightColor: 'transparent',
      touchAction: 'manipulation'
    }}
  >
    {label}
  </button>
);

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
  const [latencyMs, setLatencyMs] = useState<number>(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [waitSeconds, setWaitSeconds] = useState<number>(0);
  const [actionInfo, setActionInfo] = useState<string | null>(null);
  const [updatingRemoteAgent, setUpdatingRemoteAgent] = useState<boolean>(false);

  // Experiencia táctil (móviles / tablets): touchpad relativo tipo RustDesk/AnyDesk
  const [isTouchDevice, setIsTouchDevice] = useState<boolean>(false);
  const [touchMode, setTouchMode] = useState<TouchMode>('touchpad');
  const [scrollLock, setScrollLock] = useState<boolean>(false);
  const [showKeyboard, setShowKeyboard] = useState<boolean>(false);
  const [showTouchHint, setShowTouchHint] = useState<boolean>(true);
  const [toolbarOpen, setToolbarOpen] = useState<boolean>(false);
  const [toolbarNonce, setToolbarNonce] = useState<number>(0);
  const [modifiers, setModifiers] = useState({ ctrl: false, alt: false, shift: false, win: false });
  const [kbNotice, setKbNotice] = useState<string | null>(null);
  const [hasTextCapability, setHasTextCapability] = useState<boolean>(false);

  const lastSeqRef = useRef<number>(-1);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputQueueRef = useRef<Array<Record<string, any>>>([]);
  const lastMoveSentRef = useRef<number>(0);
  const frameCounterRef = useRef<number>(0);
  const wsRef = useRef<WebSocket | null>(null);
  const wsConnectedRef = useRef<boolean>(false);
  const wsActiveFramesRef = useRef<boolean>(false);
  const blobQueueRef = useRef<Blob[]>([]);
  const decodingRef = useRef<boolean>(false);
  const [hasFirstFrame, setHasFirstFrame] = useState<boolean>(false);
  const [transportMode, setTransportMode] = useState<'WS' | 'HTTP'>('HTTP');

  const hostCapsRef = useRef<Set<string>>(new Set());
  const screenSizeRef = useRef<{ w: number; h: number }>({ w: 1920, h: 1080 });
  const hasFirstFrameRef = useRef<boolean>(false);
  const transportReportedRef = useRef<boolean>(false);
  const pendingBitmapRef = useRef<ImageBitmap | null>(null);
  const rafDrawRef = useRef<number | null>(null);
  const latencyRef = useRef<number>(0);
  const cursorFxRef = useRef<HTMLDivElement | null>(null);
  const cursorRef = useRef<{ x: number; y: number }>({ x: 0.5, y: 0.5 });
  const touchModeRef = useRef<TouchMode>('touchpad');
  const scrollLockRef = useRef<boolean>(false);
  const controlEnabledRef = useRef<boolean>(true);
  const statusRef = useRef<string>('pending');
  const suppressMouseUntilRef = useRef<number>(0);
  const lastTapRef = useRef<{ t: number; x: number; y: number; point?: { x: number; y: number } } | null>(null);
  const keyboardInputRef = useRef<HTMLInputElement>(null);
  const touchStateRef = useRef({
    mode: 'idle' as 'idle' | 'pending' | 'move' | 'drag' | 'scroll' | 'scroll-single',
    startX: 0,
    startY: 0,
    lastX: 0,
    lastY: 0,
    endX: 0,
    endY: 0,
    moved: 0,
    startedAt: 0,
    longPressTimer: null as ReturnType<typeof setTimeout> | null,
    leftDown: false,
    scrollLastY: 0,
    scrollLastSent: 0,
    twoFingerStart: 0,
    twoFingerMoved: 0
  });

  useEffect(() => {
    screenSizeRef.current = screenSize;
  }, [screenSize]);
  useEffect(() => {
    touchModeRef.current = touchMode;
  }, [touchMode]);
  useEffect(() => {
    scrollLockRef.current = scrollLock;
  }, [scrollLock]);
  useEffect(() => {
    controlEnabledRef.current = controlEnabled;
  }, [controlEnabled]);
  useEffect(() => {
    statusRef.current = status;
  }, [status]);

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
      if (!hasFirstFrameRef.current) {
        hasFirstFrameRef.current = true;
        setHasFirstFrame(true);
      }
    };
    img.src = dataUrl;
  }, []);

  // Dibuja solo el cuadro más reciente en el siguiente frame de pantalla (evita trabajo duplicado)
  const drawLatestBitmap = useCallback(() => {
    rafDrawRef.current = null;
    const bmp = pendingBitmapRef.current;
    pendingBitmapRef.current = null;
    if (!bmp) return;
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
    if (!hasFirstFrameRef.current) {
      hasFirstFrameRef.current = true;
      setHasFirstFrame(true);
    }
  }, []);

  const scheduleBitmapDraw = useCallback((bmp: ImageBitmap) => {
    if (pendingBitmapRef.current) {
      try { pendingBitmapRef.current.close(); } catch {}
    }
    pendingBitmapRef.current = bmp;
    if (rafDrawRef.current === null) {
      rafDrawRef.current = requestAnimationFrame(() => drawLatestBitmap());
    }
  }, [drawLatestBitmap]);

  const sendFrameAck = useCallback(() => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      try { ws.send(JSON.stringify({ type: 'frame_ack' })); } catch {}
    }
  }, []);

  const processPendingBlobs = useCallback(async () => {
    if (decodingRef.current) return;
    decodingRef.current = true;
    try {
      while (blobQueueRef.current.length > 0) {
        const blob = blobQueueRef.current.shift()!;
        const header4 = new Uint8Array(await blob.slice(0, 4).arrayBuffer());
        if (
          header4.length === 4 &&
          header4[0] === 0x54 &&
          header4[1] === 0x59 &&
          header4[2] === 0x54 &&
          header4[3] === 0x31
        ) {
          const buf = await blob.arrayBuffer();
          const view = new DataView(buf);
          const screenW = view.getUint16(4, true);
          const screenH = view.getUint16(6, true);
          const tileCount = view.getUint16(8, true);
          let offset = 10;
          const tileJobs: Array<Promise<{ x: number; y: number; bmp: ImageBitmap }>> = [];

          for (let i = 0; i < tileCount && offset + 12 <= buf.byteLength; i++) {
            const x = view.getUint16(offset, true);
            const y = view.getUint16(offset + 2, true);
            const dataLen = view.getUint32(offset + 8, true);
            offset += 12;
            if (offset + dataLen > buf.byteLength) break;
            const tileBlob = blob.slice(offset, offset + dataLen);
            offset += dataLen;
            tileJobs.push(createImageBitmap(tileBlob).then((bmp) => ({ x, y, bmp })));
          }

          const decodedTiles = await Promise.all(tileJobs);
          const canvas = canvasRef.current;
          if (canvas && decodedTiles.length > 0) {
            if (screenW > 0 && screenH > 0 && (canvas.width !== screenW || canvas.height !== screenH)) {
              canvas.width = screenW;
              canvas.height = screenH;
            }
            const ctx = canvas.getContext('2d', { alpha: false });
            if (ctx) {
              ctx.imageSmoothingEnabled = true;
              ctx.imageSmoothingQuality = 'high';
              for (let i = 0; i < decodedTiles.length; i++) {
                ctx.drawImage(decodedTiles[i].bmp, decodedTiles[i].x, decodedTiles[i].y);
              }
            }
          }
          for (let i = 0; i < decodedTiles.length; i++) {
            decodedTiles[i].bmp.close();
          }
          if (!hasFirstFrameRef.current) {
            hasFirstFrameRef.current = true;
            setHasFirstFrame(true);
          }
          frameCounterRef.current += 1;
          continue;
        }

        const bmp = await createImageBitmap(blob);
        scheduleBitmapDraw(bmp);
        frameCounterRef.current += 1;
      }
    } catch {
    } finally {
      decodingRef.current = false;
    }
  }, [scheduleBitmapDraw]);

  // Medidor de FPS y latencia cada segundo + contador de espera
  useEffect(() => {
    const t = setInterval(() => {
      setFps(frameCounterRef.current);
      frameCounterRef.current = 0;
      if (latencyRef.current > 0) setLatencyMs(Math.round(latencyRef.current));
      setWaitSeconds(prev => prev + 1);
    }, 1000);
    return () => clearInterval(t);
  }, []);

  // Detección de pantalla táctil (móvil / tablet) y wake-lock durante la sesión
  useEffect(() => {
    setIsTouchDevice(isCoarsePointerDevice());
  }, []);

  useEffect(() => {
    if (status !== 'authorized') return;
    let wakeLock: any = null;
    const nav = navigator as any;
    if (nav?.wakeLock?.request) {
      nav.wakeLock.request('screen').then((lock: any) => { wakeLock = lock; }).catch(() => {});
    }
    return () => {
      try { wakeLock?.release?.(); } catch {}
    };
  }, [status]);

  // El aviso de gestos se oculta solo a los pocos segundos
  useEffect(() => {
    if (!isTouchDevice || status !== 'authorized' || !showTouchHint) return;
    const t = setTimeout(() => setShowTouchHint(false), 8000);
    return () => clearTimeout(t);
  }, [isTouchDevice, status, showTouchHint]);

  // La barra táctil se colapsa sola para no tapar la pantalla remota
  useEffect(() => {
    if (!toolbarOpen) return;
    const t = setTimeout(() => setToolbarOpen(false), 8000);
    return () => clearTimeout(t);
  }, [toolbarOpen, toolbarNonce]);

  useEffect(() => {
    if (toolbarOpen) setShowTouchHint(false);
  }, [toolbarOpen]);

  useEffect(() => {
    if (showKeyboard) setToolbarOpen(false);
  }, [showKeyboard]);

  // Ping periódico para medir la latencia real (requiere STIVIE con soporte de pong)
  useEffect(() => {
    if (status !== 'authorized') return;
    const ping = () => {
      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        try { ws.send(JSON.stringify({ type: 'ping', t: Date.now() })); } catch {}
      }
    };
    ping();
    const t = setInterval(ping, 2500);
    return () => clearInterval(t);
  }, [status]);

  // Evitar el "pull to refresh" y el scroll de la página durante el control táctil
  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    const prevOverscroll = document.body.style.overscrollBehavior;
    document.body.style.overscrollBehavior = 'none';
    if (isTouchDevice) document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
      document.body.style.overscrollBehavior = prevOverscroll;
    };
  }, [isTouchDevice]);

  // Mantener visible el campo del teclado mientras se escribe en el equipo remoto
  useEffect(() => {
    if (!showKeyboard) return;
    const t = setTimeout(() => keyboardInputRef.current?.focus(), 120);
    return () => clearTimeout(t);
  }, [showKeyboard]);

  // Bucle de polling de estado y frames en vivo
  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const poll = async () => {
      if (!active) return;
      let nextDelay = 1000;
      try {
        const res = await api.getRemoteSessionFrame(activeSessionId, lastSeqRef.current, wsActiveFramesRef.current);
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
          nextDelay = wsActiveFramesRef.current ? 2500 : 80;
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
          try { ws.send(JSON.stringify({ type: 'ping', t: Date.now() })); } catch {}
        };

        ws.onmessage = (event) => {
          if (event.data instanceof Blob) {
            wsActiveFramesRef.current = true;
            if (!transportReportedRef.current) {
              transportReportedRef.current = true;
              setTransportMode('WS');
            }
            blobQueueRef.current.push(event.data);
            sendFrameAck();
            processPendingBlobs();
            return;
          }
          if (typeof event.data === 'string') {
            if (event.data.startsWith('data:image/')) {
              wsActiveFramesRef.current = true;
              if (!transportReportedRef.current) {
                transportReportedRef.current = true;
                setTransportMode('WS');
              }
              sendFrameAck();
              drawDataUrlToCanvas(event.data);
              frameCounterRef.current += 1;
            } else if (event.data.includes('"type":"pong"')) {
              try {
                const pong = JSON.parse(event.data);
                if (pong.t > 0) latencyRef.current = Date.now() - pong.t;
              } catch {}
            } else if (event.data.includes('"host_ready"')) {
              try {
                const parsed = JSON.parse(event.data);
                if (parsed.w > 0 && parsed.h > 0) setScreenSize({ w: parsed.w, h: parsed.h });
                if (Array.isArray(parsed.caps)) {
                  hostCapsRef.current = new Set(parsed.caps);
                  setHasTextCapability(parsed.caps.includes('kt'));
                }
              } catch {}
            } else if (event.data.includes('"host_disconnected"')) {
              wsConnectedRef.current = false;
              wsActiveFramesRef.current = false;
              transportReportedRef.current = false;
              setTransportMode('HTTP');
            }
          }
        };

        ws.onclose = () => {
          wsConnectedRef.current = false;
          wsActiveFramesRef.current = false;
          transportReportedRef.current = false;
          latencyRef.current = 0;
          setLatencyMs(0);
          setTransportMode('HTTP');
          if (wsRef.current === ws) wsRef.current = null;
          if (!closed) {
            reconnectTimer = setTimeout(connectWs, 1200);
          }
        };

        ws.onerror = () => {
          wsConnectedRef.current = false;
          wsActiveFramesRef.current = false;
          transportReportedRef.current = false;
          latencyRef.current = 0;
          setLatencyMs(0);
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
      blobQueueRef.current = [];
    };
  }, [activeSessionId, status, processPendingBlobs, drawDataUrlToCanvas, sendFrameAck]);

  // Limpieza de buffers de imagen al salir del visor
  useEffect(() => {
    return () => {
      if (rafDrawRef.current !== null) cancelAnimationFrame(rafDrawRef.current);
      if (pendingBitmapRef.current) {
        try { pendingBitmapRef.current.close(); } catch {}
        pendingBitmapRef.current = null;
      }
    };
  }, []);

  const sendInputEvent = useCallback((evt: Record<string, any>) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      try {
        ws.send(JSON.stringify({ inputs: [evt] }));
        return;
      } catch {}
    }
    // Sin WebSocket: los clics y teclas van por HTTP de inmediato; solo los movimientos se agrupan
    if (evt.t !== 'mm') {
      api.sendRemoteSessionInput(activeSessionId, [evt]).catch(() => {});
      return;
    }
    inputQueueRef.current.push(evt);
  }, [activeSessionId]);

  // Fallback HTTP para envío de movimientos si WebSocket no está abierto
  useEffect(() => {
    if (status !== 'authorized') return;
    const t = setInterval(() => {
      if (inputQueueRef.current.length === 0) return;
      const batch = inputQueueRef.current.splice(0, 30);
      api.sendRemoteSessionInput(activeSessionId, batch).catch(() => {});
    }, 20);
    return () => clearInterval(t);
  }, [activeSessionId, status]);

  const getRenderRect = useCallback(() => {
    const el = canvasRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;

    const natW = el.width || screenSizeRef.current.w;
    const natH = el.height || screenSizeRef.current.h;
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
    return { left: renderLeft, top: renderTop, width: renderWidth, height: renderHeight };
  }, []);

  const getNormalizedPoint = useCallback((clientX: number, clientY: number) => {
    const rr = getRenderRect();
    if (!rr) return null;
    const x = Math.max(0, Math.min(1, (clientX - rr.left) / rr.width));
    const y = Math.max(0, Math.min(1, (clientY - rr.top) / rr.height));
    return { x: Number(x.toFixed(4)), y: Number(y.toFixed(4)) };
  }, [getRenderRect]);

  const getNormalizedCoords = (e: React.MouseEvent<HTMLElement>) => getNormalizedPoint(e.clientX, e.clientY);

  const handleMouseMove = (e: React.MouseEvent<HTMLElement>) => {
    if (Date.now() < suppressMouseUntilRef.current) return;
    if (!controlEnabled || status !== 'authorized') return;
    const now = Date.now();
    const minInterval = wsConnectedRef.current ? 16 : 45;
    if (now - lastMoveSentRef.current < minInterval) return;
    lastMoveSentRef.current = now;
    const coords = getNormalizedCoords(e);
    if (coords) {
      cursorRef.current = coords;
      sendInputEvent({ t: 'mm', x: coords.x, y: coords.y });
    }
  };

  const handleMouseDown = (e: React.MouseEvent<HTMLElement>) => {
    if (Date.now() < suppressMouseUntilRef.current) return;
    if (!controlEnabled || status !== 'authorized') return;
    e.preventDefault();
    const coords = getNormalizedCoords(e);
    if (!coords) return;
    cursorRef.current = coords;
    const btn = e.button === 2 ? 'r' : e.button === 1 ? 'm' : 'l';
    sendInputEvent({ t: 'md', x: coords.x, y: coords.y, b: btn });
  };

  const handleMouseUp = (e: React.MouseEvent<HTMLElement>) => {
    if (Date.now() < suppressMouseUntilRef.current) return;
    if (!controlEnabled || status !== 'authorized') return;
    e.preventDefault();
    const coords = getNormalizedCoords(e);
    if (!coords) return;
    cursorRef.current = coords;
    const btn = e.button === 2 ? 'r' : e.button === 1 ? 'm' : 'l';
    sendInputEvent({ t: 'mu', x: coords.x, y: coords.y, b: btn });
  };

  const handleWheel = (e: React.WheelEvent<HTMLElement>) => {
    if (Date.now() < suppressMouseUntilRef.current) return;
    if (!controlEnabled || status !== 'authorized') return;
    const delta = e.deltaY < 0 ? 120 : -120;
    sendInputEvent({ t: 'wh', d: delta });
  };

  // ============================================================
  // GESTOS TÁCTILES (RustDesk/AnyDesk style)
  // ============================================================
  const sendClickAt = useCallback((point: { x: number; y: number }, button: 'l' | 'r' = 'l') => {
    sendInputEvent({ t: 'md', x: point.x, y: point.y, b: button });
    sendInputEvent({ t: 'mu', x: point.x, y: point.y, b: button });
    vibrate(8);
  }, [sendInputEvent]);

  const sendKeyTap = useCallback((vk: number, withModifiers = true) => {
    const active: number[] = withModifiers
      ? ([
          modifiers.ctrl ? VK.CTRL : null,
          modifiers.alt ? VK.ALT : null,
          modifiers.shift ? VK.SHIFT : null,
          modifiers.win ? VK.WIN : null
        ].filter(v => v !== null) as number[])
      : [];
    active.forEach(m => sendInputEvent({ t: 'kd', vk: m }));
    sendInputEvent({ t: 'kd', vk });
    sendInputEvent({ t: 'ku', vk });
    [...active].reverse().forEach(m => sendInputEvent({ t: 'ku', vk: m }));
  }, [modifiers, sendInputEvent]);

  const sendTextToRemote = useCallback((text: string) => {
    if (!text) return;
    if (hostCapsRef.current.has('kt')) {
      sendInputEvent({ t: 'kt', b: utf8ToBase64(text) });
      return;
    }
    // Compatibilidad con agentes STIVIE antiguos: caracteres ASCII vía códigos de tecla
    let unmapped = false;
    for (const ch of text) {
      const hit = resolveCharVk(ch);
      if (!hit) { unmapped = true; continue; }
      const [vk, needsShift] = hit;
      if (needsShift) sendInputEvent({ t: 'kd', vk: VK.SHIFT });
      sendInputEvent({ t: 'kd', vk });
      sendInputEvent({ t: 'ku', vk });
      if (needsShift) sendInputEvent({ t: 'ku', vk: VK.SHIFT });
    }
    if (unmapped) {
      setKbNotice('El equipo remoto tiene STIVIE desactualizado: actualízalo para enviar acentos y ñ.');
    }
  }, [sendInputEvent]);

  // Gestos táctiles nativos (passive:false para bloquear scroll/zoom del navegador)
  useEffect(() => {
    const el = canvasRef.current;
    if (!el || !isTouchDevice) return;
    const state = touchStateRef.current;

    const clearLongPress = () => {
      if (state.longPressTimer) {
        clearTimeout(state.longPressTimer);
        state.longPressTimer = null;
      }
    };

    const moveCursorBy = (dx: number, dy: number) => {
      const rr = getRenderRect();
      if (!rr || rr.width <= 0 || rr.height <= 0) return;
      const sensitivity = 1.35;
      cursorRef.current = {
        x: Math.max(0, Math.min(1, cursorRef.current.x + (dx / rr.width) * sensitivity)),
        y: Math.max(0, Math.min(1, cursorRef.current.y + (dy / rr.height) * sensitivity))
      };
      const fx = cursorFxRef.current;
      if (fx) {
        const px = rr.left + cursorRef.current.x * rr.width;
        const py = rr.top + cursorRef.current.y * rr.height;
        fx.style.transform = `translate3d(${px}px, ${py}px, 0)`;
        fx.style.opacity = '1';
      }
    };

    const sendThrottledMove = () => {
      const t = Date.now();
      if (t - lastMoveSentRef.current < 16) return;
      lastMoveSentRef.current = t;
      sendInputEvent({ t: 'mm', x: cursorRef.current.x, y: cursorRef.current.y });
    };

    const scrollFromDelta = (dy: number, pixelsPerNotch = 9) => {
      const t = Date.now();
      if (t - state.scrollLastSent < 28) return;
      const notches = Math.max(-3, Math.min(3, Math.round(dy / pixelsPerNotch)));
      if (notches === 0) return;
      state.scrollLastSent = t;
      sendInputEvent({ t: 'wh', d: notches * 120 });
    };

    const onTouchStart = (e: TouchEvent) => {
      e.preventDefault();
      suppressMouseUntilRef.current = Date.now() + 900;
      setShowTouchHint(false);
      if (!controlEnabledRef.current || statusRef.current !== 'authorized') return;

      if (e.touches.length >= 2) {
        clearLongPress();
        if (state.leftDown) {
          sendInputEvent({ t: 'mu', x: cursorRef.current.x, y: cursorRef.current.y, b: 'l' });
          state.leftDown = false;
        }
        state.mode = 'scroll';
        state.twoFingerStart = Date.now();
        state.startedAt = Date.now();
        state.twoFingerMoved = 0;
        state.scrollLastY = (e.touches[0].clientY + e.touches[1].clientY) / 2;
        state.scrollLastSent = 0;
        return;
      }

      const t0 = e.touches[0];
      state.mode = 'pending';
      state.startX = state.lastX = state.endX = t0.clientX;
      state.startY = state.lastY = state.endY = t0.clientY;
      state.startedAt = Date.now();
      state.moved = 0;
      state.leftDown = false;
      clearLongPress();

      // Pulsación larga = mantener pulsado el botón izquierdo para arrastrar ventanas
      state.longPressTimer = setTimeout(() => {
        if (state.mode === 'pending' && state.moved < 12 && touchModeRef.current === 'touchpad') {
          state.mode = 'drag';
          state.leftDown = true;
          sendInputEvent({ t: 'md', x: cursorRef.current.x, y: cursorRef.current.y, b: 'l' });
          vibrate(18);
        }
      }, 520);
    };

    const onTouchMove = (e: TouchEvent) => {
      e.preventDefault();
      suppressMouseUntilRef.current = Date.now() + 900;
      if (!controlEnabledRef.current || statusRef.current !== 'authorized') return;

      if (e.touches.length >= 2) {
        if (state.mode !== 'scroll') {
          clearLongPress();
          state.mode = 'scroll';
          state.twoFingerStart = Date.now();
          state.startedAt = Date.now();
          state.twoFingerMoved = 0;
          state.scrollLastY = (e.touches[0].clientY + e.touches[1].clientY) / 2;
        }
        const avgY = (e.touches[0].clientY + e.touches[1].clientY) / 2;
        const dy = avgY - state.scrollLastY;
        state.scrollLastY = avgY;
        state.twoFingerMoved += Math.abs(dy);
        if (Math.abs(dy) >= 3) scrollFromDelta(dy, 12);
        return;
      }

      if (e.touches.length !== 1) return;
      const t1 = e.touches[0];
      const dx = t1.clientX - state.lastX;
      const dy = t1.clientY - state.lastY;
      state.lastX = t1.clientX;
      state.lastY = t1.clientY;
      state.endX = t1.clientX;
      state.endY = t1.clientY;
      state.moved += Math.hypot(dx, dy);

      if (state.mode === 'pending') {
        if (state.moved <= 8) return;
        clearLongPress();
        lastTapRef.current = null;
        if (touchModeRef.current === 'direct') {
          state.mode = 'drag';
          const p = getNormalizedPoint(state.startX, state.startY);
          if (p) {
            sendInputEvent({ t: 'md', x: p.x, y: p.y, b: 'l' });
            state.leftDown = true;
          }
        } else {
          state.mode = 'move';
        }
      }

      if (touchModeRef.current === 'touchpad') {
        if (scrollLockRef.current) {
          state.mode = 'scroll-single';
          if (Math.abs(dy) >= 3) scrollFromDelta(dy, 16);
          return;
        }
        if (state.mode === 'move' || state.mode === 'drag') {
          moveCursorBy(dx, dy);
          sendThrottledMove();
        }
        return;
      }

      if (state.mode === 'drag') {
        const p = getNormalizedPoint(t1.clientX, t1.clientY);
        if (p) sendInputEvent({ t: 'mm', x: p.x, y: p.y });
      }
    };

    const finishTouch = (e: TouchEvent) => {
      e.preventDefault();
      suppressMouseUntilRef.current = Date.now() + 900;
      clearLongPress();
      if (cursorFxRef.current) cursorFxRef.current.style.opacity = '0';
      if (e.touches.length > 0) return;

      const duration = Date.now() - state.startedAt;

      if (state.mode === 'scroll') {
        if (state.twoFingerMoved < 14 && duration < 460) {
          if (touchModeRef.current === 'touchpad') {
            sendClickAt({ ...cursorRef.current }, 'r');
          } else {
            const p = getNormalizedPoint(state.startX, state.startY);
            if (p) sendClickAt(p, 'r');
          }
          vibrate(12);
        }
      } else if (state.leftDown) {
        if (touchModeRef.current === 'direct') {
          const p = getNormalizedPoint(state.endX, state.endY);
          sendInputEvent({ t: 'mu', x: p?.x ?? cursorRef.current.x, y: p?.y ?? cursorRef.current.y, b: 'l' });
        } else {
          sendInputEvent({ t: 'mu', x: cursorRef.current.x, y: cursorRef.current.y, b: 'l' });
        }
        state.leftDown = false;
      } else if (state.mode === 'pending' && state.moved < 12 && duration < 700) {
        const now = Date.now();
        const last = lastTapRef.current;
        const isDoubleTap =
          !!last &&
          now - last.t < 500 &&
          Math.hypot(state.startX - last.x, state.startY - last.y) < 60;

        if (touchModeRef.current === 'touchpad') {
          sendClickAt({ ...cursorRef.current }, 'l');
          if (isDoubleTap) {
            lastTapRef.current = null;
            vibrate(16);
          } else {
            lastTapRef.current = { t: now, x: state.startX, y: state.startY };
          }
        } else {
          // En modo Directo el segundo toque se fija al punto del primero para
          // que Windows lo reconozca como doble clic aunque el dedo se mueva.
          const point = isDoubleTap && last?.point
            ? last.point
            : getNormalizedPoint(state.endX, state.endY);
          if (point) {
            sendClickAt(point, 'l');
            if (isDoubleTap) {
              lastTapRef.current = null;
              vibrate(16);
            } else {
              lastTapRef.current = { t: now, x: state.startX, y: state.startY, point };
            }
          }
        }
      }

      state.mode = 'idle';
      state.moved = 0;
    };

    const onTouchCancel = (e: TouchEvent) => {
      e.preventDefault();
      clearLongPress();
      if (state.leftDown) {
        sendInputEvent({ t: 'mu', x: cursorRef.current.x, y: cursorRef.current.y, b: 'l' });
        state.leftDown = false;
      }
      state.mode = 'idle';
      state.moved = 0;
    };

    el.addEventListener('touchstart', onTouchStart, { passive: false });
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    el.addEventListener('touchend', finishTouch, { passive: false });
    el.addEventListener('touchcancel', onTouchCancel, { passive: false });
    el.style.touchAction = 'none';

    return () => {
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', finishTouch);
      el.removeEventListener('touchcancel', onTouchCancel);
      clearLongPress();
    };
  }, [isTouchDevice, status, getRenderRect, getNormalizedPoint, sendClickAt, sendInputEvent]);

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
      el.requestFullscreen?.().then(() => {
        setIsFullscreen(true);
        // En móviles intentamos aprovechar el modo horizontal (si el navegador lo permite)
        if (isTouchDevice) {
          try {
            (screen.orientation as any)?.lock?.('landscape').catch?.(() => {});
          } catch {}
        }
      }).catch(() => {});
    } else {
      document.exitFullscreen?.().then(() => setIsFullscreen(false)).catch(() => {});
    }
  };

  const toggleTouchMode = () => {
    setTouchMode(prev => (prev === 'touchpad' ? 'direct' : 'touchpad'));
    vibrate(10);
  };

  const handleRightClick = () => {
    sendClickAt({ ...cursorRef.current }, 'r');
  };

  const resetModifiers = () => setModifiers({ ctrl: false, alt: false, shift: false, win: false });

  const pressKey = (vk: number) => {
    sendKeyTap(vk);
    resetModifiers();
    vibrate(8);
  };

  const sendCombo = (vks: number[]) => {
    vks.forEach(v => sendInputEvent({ t: 'kd', vk: v }));
    [...vks].reverse().forEach(v => sendInputEvent({ t: 'ku', vk: v }));
    resetModifiers();
    vibrate(10);
  };

  const handleKeyboardInput = (e: React.FormEvent<HTMLInputElement>) => {
    const native = e.nativeEvent as InputEvent;
    if (native && native.isComposing) return;
    const value = e.currentTarget.value;
    if (!value) return;
    e.currentTarget.value = '';
    setKbNotice(null);
    resetModifiers();
    sendTextToRemote(value);
  };

  const handleKeyboardKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      pressKey(VK.ENTER);
    } else if (e.key === 'Backspace' && !e.currentTarget.value) {
      e.preventDefault();
      pressKey(VK.BACK);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setShowKeyboard(false);
    }
  };

  const toggleModifier = (key: keyof typeof modifiers) => {
    setModifiers(prev => ({ ...prev, [key]: !prev[key] }));
  };

  // Reinicia el temporizador de auto-ocultado al usar cualquier control
  const panelAction = (fn: () => void) => () => {
    fn();
    setToolbarNonce(n => n + 1);
  };

  return (
    <div
      ref={containerRef}
      style={{
        height: '100dvh',
        minHeight: '100dvh',
        maxHeight: '100dvh',
        overflow: 'hidden',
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
      <header className="remote-viewer-header" style={{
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
          <div className="remote-brand-badge" style={{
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
              <span className="remote-viewer-title" style={{ fontWeight: 800, fontSize: '0.95rem', color: 'var(--text-primary)', fontFamily: "'Space Grotesk', sans-serif" }}>
                Asistencia Remota • {hostname}
              </span>
              {status === 'authorized' && (
                <span
                  title={`En vivo • ${screenSize.w}×${screenSize.h} • ${fps} FPS • ${transportMode}${latencyMs > 0 ? ` • ~${latencyMs} ms` : ''}`}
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
            <div className="remote-viewer-subtitle" style={{ fontSize: '0.72rem', color: 'var(--text-secondary)' }}>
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

        <div className="remote-viewer-header-actions" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          {status === 'authorized' && (
            <>
              <button
                type="button"
                onClick={() => setControlEnabled(prev => !prev)}
                className="btn-flat"
                title={controlEnabled ? 'Desactivar control remoto' : 'Activar control remoto'}
                aria-label={controlEnabled ? 'Desactivar control remoto' : 'Activar control remoto'}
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

              {!isTouchDevice && (
                <>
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
            </>
          )}

          {status !== 'ended' && status !== 'rejected' && (
            <button
              type="button"
              onClick={handleEndSession}
              className="btn-flat btn-danger"
              title="Finalizar sesión remota"
              aria-label="Finalizar sesión remota"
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
        minHeight: 0,
        display: 'flex',
        alignItems: nativeScale && status === 'authorized' ? 'flex-start' : 'center',
        justifyContent: nativeScale && status === 'authorized' ? 'flex-start' : 'center',
        padding: status === 'authorized' ? '0px' : '24px',
        overflow: nativeScale && status === 'authorized' ? 'auto' : (status === 'authorized' ? 'hidden' : 'auto'),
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
                height: nativeScale ? 'auto' : '100%',
                maxWidth: nativeScale ? 'none' : '100%',
                maxHeight: nativeScale ? 'none' : '100%',
                objectFit: nativeScale ? 'initial' : 'contain',
                borderRadius: '0px',
                border: 'none',
                boxSizing: 'border-box',
                cursor: 'default',
                touchAction: 'none',
                WebkitUserSelect: 'none',
                userSelect: 'none',
                WebkitTouchCallout: 'none'
              } as React.CSSProperties}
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

      {/* Indicador local del cursor (feedback instantáneo en modo Touchpad) */}
      {status === 'authorized' && isTouchDevice && touchMode === 'touchpad' && (
        <div
          ref={cursorFxRef}
          className="remote-cursor-fx"
          aria-hidden="true"
          style={{
            position: 'fixed',
            left: 0,
            top: 0,
            width: '22px',
            height: '22px',
            marginLeft: '-11px',
            marginTop: '-11px',
            borderRadius: '50%',
            border: '2px solid rgba(253, 186, 48, 0.95)',
            boxShadow: '0 0 10px rgba(253, 186, 48, 0.55)',
            backgroundColor: 'rgba(253, 186, 48, 0.08)',
            pointerEvents: 'none',
            zIndex: 60,
            opacity: 0,
            transition: 'opacity 0.25s ease',
            willChange: 'transform'
          }}
        />
      )}

      {/* Aviso de gestos táctiles (compacto, arriba y autodisolvente) */}
      {status === 'authorized' && isTouchDevice && showTouchHint && !showKeyboard && (
        <div
          className="remote-touch-hint"
          style={{
            position: 'fixed',
            top: 'calc(50px + env(safe-area-inset-top, 0px))',
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 65,
            maxWidth: 'calc(100vw - 16px)',
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            padding: '6px 8px 6px 10px',
            borderRadius: '10px',
            backgroundColor: 'rgba(9, 13, 24, 0.88)',
            border: '1px solid rgba(253, 186, 48, 0.35)',
            color: '#e2e8f0',
            fontSize: '0.64rem',
            fontWeight: 600,
            lineHeight: 1.35,
            boxShadow: '0 8px 24px rgba(0,0,0,0.4)'
          }}
        >
          <Hand size={14} color="#FDBA30" style={{ flexShrink: 0 }} />
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            Arrastra = mover · Toca = clic · 2 dedos = scroll
          </span>
          <button
            type="button"
            onClick={() => setShowTouchHint(false)}
            aria-label="Cerrar aviso"
            style={{ background: 'transparent', border: 'none', color: '#94a3b8', padding: '1px', display: 'flex', cursor: 'pointer', flexShrink: 0 }}
          >
            <X size={13} />
          </button>
        </div>
      )}

      {/* Controles táctiles: botón flotante discreto + panel colapsable */}
      {status === 'authorized' && isTouchDevice && !showKeyboard && (
        <>
          {toolbarOpen && (
            <div
              className="remote-touch-panel"
              style={{
                position: 'fixed',
                right: 'calc(10px + env(safe-area-inset-right, 0px))',
                bottom: 'calc(70px + env(safe-area-inset-bottom, 0px))',
                zIndex: 72,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: '5px',
                padding: '7px',
                borderRadius: '16px',
                backgroundColor: 'rgba(9, 13, 24, 0.9)',
                border: '1px solid rgba(255, 255, 255, 0.12)',
                boxShadow: '0 14px 40px rgba(0, 0, 0, 0.5)',
                backdropFilter: 'blur(18px)',
                WebkitBackdropFilter: 'blur(18px)'
              }}
            >
              <div
                title="Latencia estimada de ida y vuelta"
                style={{
                  fontSize: '0.5rem',
                  fontWeight: 800,
                  lineHeight: 1.2,
                  color: latencyMs === 0 ? '#94a3b8' : (latencyMs < 120 ? '#34d399' : latencyMs < 220 ? '#fbbf24' : '#f87171')
                }}
              >
                {latencyMs > 0 ? `${latencyMs} ms` : '— ms'}
              </div>
              <TouchBarButton
                icon={Hand}
                label={touchMode === 'touchpad' ? 'Touchpad' : 'Directo'}
                onClick={panelAction(toggleTouchMode)}
                active
              />
              <TouchBarButton icon={MousePointerClick} label="Der." onClick={panelAction(handleRightClick)} />
              <TouchBarButton
                icon={ArrowUpDown}
                label="Scroll"
                onClick={panelAction(() => setScrollLock(prev => !prev))}
                active={scrollLock}
              />
              <TouchBarButton
                icon={Keyboard}
                label="Teclado"
                onClick={panelAction(() => setShowKeyboard(true))}
              />
              <TouchBarButton
                icon={isFullscreen ? Minimize2 : Maximize2}
                label="Pantalla"
                onClick={panelAction(toggleFullscreen)}
                active={isFullscreen}
              />
            </div>
          )}

          <button
            type="button"
            onClick={() => setToolbarOpen(prev => !prev)}
            aria-label="Controles táctiles"
            aria-expanded={toolbarOpen}
            className="remote-touch-fab"
            style={{
              position: 'fixed',
              right: 'calc(10px + env(safe-area-inset-right, 0px))',
              bottom: 'calc(10px + env(safe-area-inset-bottom, 0px))',
              zIndex: 73,
              width: '50px',
              height: '50px',
              borderRadius: '50%',
              backgroundColor: 'rgba(9, 13, 24, 0.78)',
              border: '1.5px solid rgba(253, 186, 48, 0.55)',
              color: '#FDBA30',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              boxShadow: '0 8px 22px rgba(0, 0, 0, 0.42)',
              opacity: toolbarOpen ? 0.96 : 0.7,
              backdropFilter: 'blur(12px)',
              WebkitBackdropFilter: 'blur(12px)',
              touchAction: 'manipulation',
              WebkitTapHighlightColor: 'transparent',
              transition: 'opacity 0.2s ease, transform 0.15s ease'
            }}
          >
            {toolbarOpen ? <X size={20} /> : <MousePointer2 size={21} />}
          </button>
        </>
      )}

      {/* Teclado en pantalla con atajos y texto Unicode */}
      {status === 'authorized' && isTouchDevice && showKeyboard && (
        <div
          className="remote-keyboard-sheet"
          style={{
            position: 'fixed',
            left: '50%',
            bottom: 'calc(12px + env(safe-area-inset-bottom, 0px))',
            transform: 'translateX(-50%)',
            zIndex: 80,
            width: 'min(560px, calc(100vw - 12px))',
            maxHeight: 'calc(100dvh - 90px)',
            overflowY: 'auto',
            padding: '12px',
            borderRadius: '18px',
            backgroundColor: 'rgba(9, 13, 24, 0.96)',
            border: '1px solid rgba(255, 255, 255, 0.16)',
            boxShadow: '0 20px 55px rgba(0, 0, 0, 0.6)',
            backdropFilter: 'blur(20px)',
            WebkitBackdropFilter: 'blur(20px)',
            display: 'flex',
            flexDirection: 'column',
            gap: '9px',
            color: '#e2e8f0'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.78rem', fontWeight: 800 }}>
              <Keyboard size={15} color="#FDBA30" />
              Teclado del equipo remoto
            </span>
            <button
              type="button"
              onClick={() => setShowKeyboard(false)}
              aria-label="Cerrar teclado"
              style={{ background: 'transparent', border: 'none', color: '#94a3b8', display: 'flex', padding: '4px', cursor: 'pointer' }}
            >
              <X size={16} />
            </button>
          </div>

          <input
            ref={keyboardInputRef}
            type="text"
            inputMode="text"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            placeholder="Escribe aquí para el equipo remoto…"
            onInput={handleKeyboardInput}
            onKeyDown={handleKeyboardKeyDown}
            onCompositionEnd={(e) => {
              const value = e.currentTarget.value;
              if (!value) return;
              e.currentTarget.value = '';
              setKbNotice(null);
              resetModifiers();
              sendTextToRemote(value);
            }}
            style={{
              width: '100%',
              height: '42px',
              padding: '0 12px',
              borderRadius: '10px',
              border: '1px solid rgba(255, 255, 255, 0.16)',
              backgroundColor: 'rgba(255, 255, 255, 0.08)',
              color: '#ffffff',
              fontSize: '0.86rem',
              outline: 'none'
            }}
          />

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px' }}>
            {([
              { key: 'ctrl' as const, label: 'Ctrl' },
              { key: 'alt' as const, label: 'Alt' },
              { key: 'shift' as const, label: 'Shift' },
              { key: 'win' as const, label: 'Win' }
            ]).map(m => (
              <KeyboardKey
                key={m.key}
                label={m.label}
                active={modifiers[m.key]}
                onPress={() => toggleModifier(m.key)}
              />
            ))}
            <span style={{ display: 'inline-flex', alignItems: 'center', fontSize: '0.62rem', color: '#94a3b8', marginLeft: '2px' }}>
              (se aplican a la siguiente tecla)
            </span>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px' }}>
            {[
              { label: 'Esc', vk: VK.ESC },
              { label: 'Tab', vk: VK.TAB },
              { label: <CornerDownLeft size={15} />, vk: VK.ENTER, aria: 'Enter' },
              { label: <Delete size={15} />, vk: VK.BACK, aria: 'Retroceso' },
              { label: 'Supr', vk: VK.DEL },
              { label: <ArrowLeft size={15} />, vk: VK.LEFT, aria: 'Flecha izquierda' },
              { label: <ArrowUp size={15} />, vk: VK.UP, aria: 'Flecha arriba' },
              { label: <ArrowDown size={15} />, vk: VK.DOWN, aria: 'Flecha abajo' },
              { label: <ArrowRight size={15} />, vk: VK.RIGHT, aria: 'Flecha derecha' }
            ].map((k, i) => (
              <KeyboardKey key={i} label={k.label} onPress={() => pressKey(k.vk)} ariaLabel={(k as any).aria || (typeof k.label === 'string' ? k.label : undefined)} />
            ))}
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px' }}>
            {[
              { label: 'Alt+Tab', vks: [VK.ALT, VK.TAB] },
              { label: 'Ctrl+C', vks: [VK.CTRL, VK.C] },
              { label: 'Ctrl+V', vks: [VK.CTRL, VK.V] },
              { label: 'Ctrl+Z', vks: [VK.CTRL, VK.Z] },
              { label: 'Ctrl+A', vks: [VK.CTRL, VK.A] },
              { label: 'Win+D', vks: [VK.WIN, VK.D] },
              { label: 'Alt+F4', vks: [VK.ALT, VK.F4] },
              { label: 'F5', vks: [VK.F5] }
            ].map(c => (
              <KeyboardKey key={c.label} label={c.label} wide onPress={() => sendCombo(c.vks)} />
            ))}
          </div>

          <div style={{ fontSize: '0.66rem', lineHeight: 1.35, color: kbNotice ? '#fbbf24' : (hasTextCapability ? '#34d399' : '#94a3b8') }}>
            {kbNotice || (hasTextCapability
              ? 'Teclado directo activo: acentos, ñ y símbolos se envían al equipo remoto.'
              : 'Consejo: actualiza STIVIE en el equipo remoto para enviar acentos y ñ.')}
          </div>
        </div>
      )}
    </div>
  );
};
