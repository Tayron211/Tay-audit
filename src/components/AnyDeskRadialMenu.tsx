import React, { useState } from 'react';
import {
  Wrench,
  Keyboard,
  Monitor,
  Zap,
  X,
  Mouse,
  Hand,
  ArrowUpDown,
  MoreHorizontal,
  ChevronsRight,
  Minimize2
} from 'lucide-react';

export interface AnyDeskRadialMenuProps {
  open: boolean;
  onToggleOpen: () => void;
  onClose: () => void;
  touchMode: 'touchpad' | 'direct';
  onSetTouchMode: (mode: 'touchpad' | 'direct') => void;
  scrollLock: boolean;
  onToggleScrollLock: () => void;
  controlEnabled: boolean;
  onToggleControl: () => void;
  nativeScale: boolean;
  onToggleNativeScale: () => void;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
  onOpenKeyboard: () => void;
  onRightClick: () => void;
  onQuickAction: () => void;
  onEndSession: () => void;
  latencyMs: number;
}

interface WedgeDef {
  id: string;
  label: string;
  color: string;
  icon: React.ComponentType<{ size?: number; color?: string; strokeWidth?: number }>;
  onClick: () => void;
}

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = (angleDeg * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad)
  };
}

function describeAnnularWedge(
  cx: number,
  cy: number,
  rInner: number,
  rOuter: number,
  startDeg: number,
  endDeg: number
): string {
  const p1 = polarToCartesian(cx, cy, rOuter, startDeg);
  const p2 = polarToCartesian(cx, cy, rOuter, endDeg);
  const p3 = polarToCartesian(cx, cy, rInner, endDeg);
  const p4 = polarToCartesian(cx, cy, rInner, startDeg);
  const largeArc = Math.abs(endDeg - startDeg) > 180 ? 1 : 0;
  return [
    `M ${p1.x.toFixed(2)} ${p1.y.toFixed(2)}`,
    `A ${rOuter} ${rOuter} 0 ${largeArc} 1 ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`,
    `L ${p3.x.toFixed(2)} ${p3.y.toFixed(2)}`,
    `A ${rInner} ${rInner} 0 ${largeArc} 0 ${p4.x.toFixed(2)} ${p4.y.toFixed(2)}`,
    'Z'
  ].join(' ');
}

export const AnyDeskRadialMenu: React.FC<AnyDeskRadialMenuProps> = ({
  open,
  onToggleOpen,
  onClose,
  touchMode,
  onSetTouchMode,
  scrollLock,
  onToggleScrollLock,
  controlEnabled,
  onToggleControl,
  nativeScale,
  onToggleNativeScale,
  isFullscreen,
  onToggleFullscreen,
  onOpenKeyboard,
  onRightClick,
  onQuickAction,
  onEndSession,
  latencyMs
}) => {
  const [pressedId, setPressedId] = useState<string | null>(null);
  const [activeHint, setActiveHint] = useState<string | null>(null);

  // Semicírculo izquierdo: de 90° (abajo, 6 en punto) a 270° (arriba, 12 en punto) en sentido horario
  // 5 sectores de 36° cada uno: [234..270] arriba -> [90..126] abajo
  const cx = 178;
  const cy = 178;
  const innerR1 = 44;
  const innerR2 = 104;
  const outerR1 = 106;
  const outerR2 = 168;

  const innerWedges: WedgeDef[] = [
    {
      id: 'scale',
      label: nativeScale ? 'Vista Ajustada' : 'Zoom Real 1:1',
      color: nativeScale ? '#0ea5e9' : '#1b7fb2',
      icon: Wrench,
      onClick: onToggleNativeScale
    },
    {
      id: 'control',
      label: controlEnabled ? 'Control Activo' : 'Solo Ver',
      color: controlEnabled ? '#e59f0b' : '#475569',
      icon: Keyboard,
      onClick: onToggleControl
    },
    {
      id: 'fullscreen',
      label: isFullscreen ? 'Salir Pantalla Completa' : 'Pantalla Completa',
      color: isFullscreen ? '#0284c7' : '#1b7fb2',
      icon: isFullscreen ? Minimize2 : Monitor,
      onClick: onToggleFullscreen
    },
    {
      id: 'quick',
      label: 'Acciones Rápidas (Alt+Tab / Win)',
      color: '#1b7fb2',
      icon: Zap,
      onClick: onQuickAction
    },
    {
      id: 'end',
      label: 'Finalizar Sesión',
      color: '#d9532f',
      icon: X,
      onClick: onEndSession
    }
  ];

  const outerWedges: WedgeDef[] = [
    {
      id: 'rclick',
      label: 'Clic Derecho',
      color: '#1b7fb2',
      icon: MoreHorizontal,
      onClick: onRightClick
    },
    {
      id: 'keyboard',
      label: 'Abrir Teclado',
      color: '#1b7fb2',
      icon: Keyboard,
      onClick: onOpenKeyboard
    },
    {
      id: 'touchpad',
      label: 'Modo Mouse / Trackpad',
      color: touchMode === 'touchpad' ? '#5cad66' : '#1b7fb2',
      icon: Mouse,
      onClick: () => onSetTouchMode('touchpad')
    },
    {
      id: 'scroll',
      label: scrollLock ? 'Desactivar Scroll' : 'Modo Scroll',
      color: scrollLock ? '#0ea5e9' : '#1b7fb2',
      icon: ArrowUpDown,
      onClick: onToggleScrollLock
    },
    {
      id: 'direct',
      label: 'Modo Táctil Directo',
      color: touchMode === 'direct' ? '#5cad66' : '#7b8084',
      icon: Hand,
      onClick: () => onSetTouchMode('direct')
    }
  ];

  const triggerWedge = (w: WedgeDef) => {
    setPressedId(w.id);
    setActiveHint(w.label);
    setTimeout(() => setPressedId(null), 160);
    w.onClick();
    if (w.id === 'keyboard' || w.id === 'end' || w.id === 'quick') {
      onClose();
    }
  };

  // Ángulos desde arriba (270°) hacia abajo (90°) en el lado izquierdo:
  // Wedge 0 (arriba): 234° -> 270°
  // Wedge 1: 198° -> 234°
  // Wedge 2 (centro): 162° -> 198°
  // Wedge 3: 126° -> 162°
  // Wedge 4 (abajo): 90° -> 126°
  const angleRanges: Array<[number, number]> = [
    [234, 270],
    [198, 234],
    [162, 198],
    [126, 162],
    [90, 126]
  ];

  return (
    <>
      {/* Backdrop transparente para cerrar la rueda al tocar fuera */}
      {open && (
        <div
          onClick={onClose}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 70,
            backgroundColor: 'rgba(0, 0, 0, 0.18)',
            backdropFilter: 'blur(1px)',
            WebkitBackdropFilter: 'blur(1px)'
          }}
        />
      )}

      {/* Contenedor anclado al borde derecho */}
      <div
        style={{
          position: 'fixed',
          right: 'calc(0px + env(safe-area-inset-right, 0px))',
          top: '54%',
          transform: 'translateY(-50%)',
          zIndex: 74,
          width: open ? '210px' : '58px',
          height: open ? '356px' : '58px',
          pointerEvents: 'none',
          transition: 'width 0.28s cubic-bezier(0.16, 1, 0.3, 1), height 0.28s cubic-bezier(0.16, 1, 0.3, 1)'
        }}
      >
        {/* Píldora de estado / hint encima de la rueda */}
        {open && (
          <div
            style={{
              position: 'absolute',
              right: '14px',
              top: '-34px',
              padding: '4px 10px',
              borderRadius: '999px',
              backgroundColor: 'rgba(9, 13, 24, 0.88)',
              border: '1px solid rgba(255, 255, 255, 0.16)',
              color: '#f8fafc',
              fontSize: '0.66rem',
              fontWeight: 700,
              whiteSpace: 'nowrap',
              boxShadow: '0 6px 18px rgba(0, 0, 0, 0.38)',
              pointerEvents: 'none'
            }}
          >
            {activeHint || (touchMode === 'touchpad' ? 'Trackpad' : 'Táctil Directo')}
            {latencyMs > 0 ? ` • ${latencyMs} ms` : ''}
          </div>
        )}

        {/* Rueda Radial SVG de 2 Anillos */}
        <div
          style={{
            position: 'absolute',
            right: '0px',
            top: '50%',
            width: '210px',
            height: '356px',
            transformOrigin: '178px 178px',
            transform: open
              ? 'translateY(-50%) scale(1) rotate(0deg)'
              : 'translateY(-50%) scale(0.25) rotate(28deg)',
            opacity: open ? 1 : 0,
            pointerEvents: open ? 'auto' : 'none',
            transition: 'transform 0.3s cubic-bezier(0.16, 1, 0.3, 1), opacity 0.22s ease',
            filter: 'drop-shadow(-6px 8px 20px rgba(0, 0, 0, 0.42))'
          }}
        >
          <svg
            viewBox="0 0 210 356"
            style={{ width: '100%', height: '100%', overflow: 'visible', touchAction: 'manipulation' }}
          >
            {/* Halo central gris suave estilo AnyDesk */}
            <circle cx={cx} cy={cy} r={innerR1} fill="rgba(235, 238, 242, 0.92)" />

            {/* Anillo Exterior (5 sectores) */}
            {outerWedges.map((w, i) => {
              const [a1, a2] = angleRanges[i];
              const mid = (a1 + a2) / 2;
              const iconPos = polarToCartesian(cx, cy, (outerR1 + outerR2) / 2, mid);
              const Icon = w.icon;
              const isPressed = pressedId === w.id;
              return (
                <g
                  key={w.id}
                  onClick={(e) => {
                    e.stopPropagation();
                    triggerWedge(w);
                  }}
                  style={{
                    cursor: 'pointer',
                    transformOrigin: `${cx}px ${cy}px`,
                    transform: isPressed ? 'scale(0.96)' : 'scale(1)',
                    transition: 'transform 0.14s ease'
                  }}
                >
                  <path
                    d={describeAnnularWedge(cx, cy, outerR1, outerR2, a1, a2)}
                    fill={w.color}
                    stroke="rgba(255, 255, 255, 0.28)"
                    strokeWidth="1.2"
                  />
                  <g transform={`translate(${iconPos.x - 10}, ${iconPos.y - 10})`}>
                    <Icon size={20} color="#ffffff" strokeWidth={2.2} />
                  </g>
                </g>
              );
            })}

            {/* Anillo Interior (5 sectores) */}
            {innerWedges.map((w, i) => {
              const [a1, a2] = angleRanges[i];
              const mid = (a1 + a2) / 2;
              const iconPos = polarToCartesian(cx, cy, (innerR1 + innerR2) / 2, mid);
              const Icon = w.icon;
              const isPressed = pressedId === w.id;
              return (
                <g
                  key={w.id}
                  onClick={(e) => {
                    e.stopPropagation();
                    triggerWedge(w);
                  }}
                  style={{
                    cursor: 'pointer',
                    transformOrigin: `${cx}px ${cy}px`,
                    transform: isPressed ? 'scale(0.95)' : 'scale(1)',
                    transition: 'transform 0.14s ease'
                  }}
                >
                  <path
                    d={describeAnnularWedge(cx, cy, innerR1, innerR2, a1, a2)}
                    fill={w.color}
                    stroke="rgba(255, 255, 255, 0.32)"
                    strokeWidth="1.2"
                  />
                  <g transform={`translate(${iconPos.x - 9}, ${iconPos.y - 9})`}>
                    <Icon size={18} color="#ffffff" strokeWidth={2.2} />
                  </g>
                </g>
              );
            })}
          </svg>
        </div>

        {/* Botón Central Flotante estilo AnyDesk (anclado al borde derecho) */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleOpen();
          }}
          aria-label={open ? 'Cerrar menú radial' : 'Abrir controles remotos'}
          aria-expanded={open}
          style={{
            position: 'absolute',
            right: '8px',
            top: '50%',
            transform: open ? 'translateY(-50%) scale(0.95)' : 'translateY(-50%) scale(1)',
            width: '48px',
            height: '48px',
            borderRadius: '12px',
            backgroundColor: open ? '#7c8184' : 'rgba(110, 115, 120, 0.85)',
            border: '1.5px solid rgba(255, 255, 255, 0.35)',
            color: '#ffffff',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            boxShadow: '0 6px 20px rgba(0, 0, 0, 0.42)',
            backdropFilter: 'blur(10px)',
            WebkitBackdropFilter: 'blur(10px)',
            pointerEvents: 'auto',
            cursor: 'pointer',
            touchAction: 'manipulation',
            WebkitTapHighlightColor: 'transparent',
            transition: 'transform 0.2s cubic-bezier(0.16, 1, 0.3, 1), background-color 0.2s ease'
          }}
        >
          <ChevronsRight
            size={22}
            style={{
              transform: open ? 'rotate(0deg)' : 'rotate(180deg)',
              transition: 'transform 0.26s cubic-bezier(0.16, 1, 0.3, 1)'
            }}
          />
        </button>
      </div>
    </>
  );
};
