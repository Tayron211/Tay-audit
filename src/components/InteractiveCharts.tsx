import React, { useEffect, useState } from 'react';
import { ArrowUpRight } from 'lucide-react';

export interface KpiMiniCardProps {
  label: string;
  value: string | number;
  subLabel?: string;
  accentColor: string;
  progress?: number; // 0..100
  onClick?: () => void;
  delayMs?: number;
}

export const KpiMiniCard: React.FC<KpiMiniCardProps> = ({
  label,
  value,
  subLabel,
  accentColor,
  progress = 100,
  onClick,
  delayMs = 0
}) => {
  const [mounted, setMounted] = useState(false);
  const [hovered, setHovered] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setMounted(true), 20 + delayMs);
    return () => clearTimeout(t);
  }, [delayMs]);

  const pct = Math.max(0, Math.min(100, progress));

  return (
    <div
      onClick={onClick}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      style={{
        padding: '13px 15px 11px',
        borderRadius: '13px',
        background: `linear-gradient(145deg, ${accentColor}12 0%, var(--bg-acrylic-card) 78%)`,
        border: `1.25px solid ${hovered ? accentColor : `${accentColor}42`}`,
        boxShadow: hovered
          ? `0 10px 24px -8px ${accentColor}40, inset 0 1px 0 rgba(255,255,255,0.08)`
          : '0 2px 10px rgba(0,0,0,0.06), inset 0 1px 0 rgba(255,255,255,0.05)',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        gap: '8px',
        cursor: onClick ? 'pointer' : 'default',
        transform: mounted
          ? hovered
            ? 'translateY(-3px)'
            : 'translateY(0)'
          : 'translateY(8px)',
        opacity: mounted ? 1 : 0,
        transition: 'transform 0.35s cubic-bezier(0.16, 1, 0.3, 1), opacity 0.35s ease, border-color 0.2s ease, box-shadow 0.2s ease',
        minWidth: 0
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px' }}>
        <span style={{
          fontSize: '0.67rem',
          fontWeight: 800,
          letterSpacing: '0.05em',
          textTransform: 'uppercase',
          color: accentColor,
          whiteSpace: 'nowrap',
          overflow: 'hidden',
          textOverflow: 'ellipsis'
        }}>
          {label}
        </span>
        {onClick && (
          <ArrowUpRight
            size={13}
            color={accentColor}
            style={{
              flexShrink: 0,
              opacity: hovered ? 1 : 0.7,
              transform: hovered ? 'translate(1px, -1px)' : 'none',
              transition: 'transform 0.2s ease, opacity 0.2s ease'
            }}
          />
        )}
      </div>

      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: '8px' }}>
        <span style={{
          fontSize: '1.48rem',
          fontWeight: 900,
          lineHeight: 1,
          color: 'var(--text-primary)',
          fontFamily: "'Space Grotesk', 'JetBrains Mono', sans-serif"
        }}>
          {value}
        </span>
        {subLabel && (
          <span style={{
            fontSize: '0.70rem',
            fontWeight: 600,
            color: 'var(--text-secondary)',
            whiteSpace: 'nowrap'
          }}>
            {subLabel}
          </span>
        )}
      </div>

      <div style={{
        width: '100%',
        height: '3.5px',
        borderRadius: '999px',
        backgroundColor: `${accentColor}1f`,
        overflow: 'hidden'
      }}>
        <div style={{
          height: '100%',
          width: mounted ? `${pct}%` : '0%',
          backgroundColor: accentColor,
          borderRadius: '999px',
          transition: 'width 0.75s cubic-bezier(0.16, 1, 0.3, 1)'
        }} />
      </div>
    </div>
  );
};

export interface DonutSegment {
  id: string;
  label: string;
  count: number;
  color: string;
}

interface InteractiveDonutCardProps {
  title: string;
  rightLabel: string;
  centerLabel: string;
  centerPct: number;
  segments: DonutSegment[];
  onSelectSegment?: (id: string) => void;
}

export const InteractiveDonutCard: React.FC<InteractiveDonutCardProps> = ({
  title,
  rightLabel,
  centerLabel,
  centerPct,
  segments,
  onSelectSegment
}) => {
  const [mounted, setMounted] = useState(false);
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  useEffect(() => {
    const id = requestAnimationFrame(() => setMounted(true));
    return () => cancelAnimationFrame(id);
  }, []);

  const total = segments.reduce((acc, s) => acc + s.count, 0);
  const radius = 42;
  const circumference = 2 * Math.PI * radius;

  let cumulativePct = 0;
  const computed = segments.map(seg => {
    const pct = total > 0 ? (seg.count / total) * 100 : 0;
    const startPct = cumulativePct;
    cumulativePct += pct;
    return {
      ...seg,
      pct: Math.round(pct),
      rawPct: pct,
      startPct
    };
  });

  const activeSeg = hoveredId ? computed.find(s => s.id === hoveredId) : null;
  const displayPct = activeSeg ? activeSeg.pct : centerPct;
  const displayLabel = activeSeg ? activeSeg.label : centerLabel;

  const [animatedPct, setAnimatedPct] = useState<number>(centerPct);
  const animatedPctRef = React.useRef<number>(centerPct);

  useEffect(() => {
    const from = animatedPctRef.current;
    const to = displayPct;
    if (from === to) return;
    const duration = 260;
    const start = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      const next = Math.round(from + (to - from) * eased);
      animatedPctRef.current = next;
      setAnimatedPct(next);
      if (t < 1) {
        rafId = requestAnimationFrame(tick);
      } else {
        animatedPctRef.current = to;
        setAnimatedPct(to);
      }
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [displayPct]);

  return (
    <div
      className="acrylic-card"
      style={{
        padding: '18px 20px',
        borderRadius: '14px',
        border: '1px solid var(--border-acrylic)',
        boxShadow: '0 4px 18px rgba(0, 0, 0, 0.08), inset 0 1px 0 rgba(255, 255, 255, 0.05)',
        display: 'flex',
        flexDirection: 'column',
        gap: '14px'
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
        <span style={{
          fontSize: '0.73rem',
          fontWeight: 800,
          letterSpacing: '0.05em',
          color: 'var(--text-primary)',
          textTransform: 'uppercase'
        }}>
          {title}
        </span>
        <span style={{
          fontSize: '0.72rem',
          fontWeight: activeSeg ? 700 : 600,
          color: activeSeg ? activeSeg.color : 'var(--text-muted)',
          transition: 'color 0.18s ease'
        }}>
          {activeSeg ? `${activeSeg.label} · ${activeSeg.count}` : rightLabel}
        </span>
      </div>

      <div style={{
        display: 'flex',
        alignItems: 'center',
        gap: '18px',
        flexWrap: 'wrap'
      }}>
        {/* SVG Donut Ring */}
        <div style={{
          position: 'relative',
          width: '116px',
          height: '116px',
          flexShrink: 0,
          transform: hoveredId ? 'scale(1.05)' : 'scale(1)',
          transition: 'transform 0.25s cubic-bezier(0.16, 1, 0.3, 1)'
        }}>
          <svg viewBox="0 0 116 116" style={{ width: '100%', height: '100%', transform: 'rotate(-90deg)', overflow: 'visible' }}>
            <circle
              cx="58"
              cy="58"
              r={radius}
              fill="none"
              stroke={activeSeg && activeSeg.count === 0 ? `${activeSeg.color}55` : 'var(--border-acrylic)'}
              strokeWidth={activeSeg && activeSeg.count === 0 ? 14 : 12}
              style={{ transition: 'stroke 0.22s ease, stroke-width 0.22s ease' }}
            />
            {!activeSeg && total > 0 && (() => {
              const nonZeroCount = computed.filter(s => s.count > 0).length;
              return computed.map(seg => {
                if (seg.count <= 0) return null;
                const rawLen = (seg.rawPct / 100) * circumference;
                const visibleLen = nonZeroCount === 1
                  ? Math.max(4, circumference - 4)
                  : Math.max(2, rawLen - 3);
                const gapOffset = -((seg.startPct / 100) * circumference + 1.5);
                return (
                  <circle
                    key={seg.id}
                    cx="58"
                    cy="58"
                    r={radius}
                    fill="none"
                    stroke={seg.color}
                    strokeWidth={12}
                    strokeDasharray={mounted ? `${visibleLen} ${circumference}` : `0 ${circumference}`}
                    strokeDashoffset={gapOffset}
                    strokeLinecap="butt"
                    style={{
                      cursor: onSelectSegment ? 'pointer' : 'default',
                      transition: 'stroke-dasharray 0.75s cubic-bezier(0.16, 1, 0.3, 1)'
                    }}
                    onMouseEnter={() => setHoveredId(seg.id)}
                    onMouseLeave={() => setHoveredId(null)}
                    onClick={() => onSelectSegment?.(seg.id)}
                  />
                );
              });
            })()}
            {activeSeg && activeSeg.count > 0 && (
              <circle
                cx="58"
                cy="58"
                r={radius}
                fill="none"
                stroke={activeSeg.color}
                strokeWidth={15}
                strokeDasharray={`${Math.max(4, (activeSeg.rawPct / 100) * circumference - (activeSeg.rawPct >= 99.9 ? 0 : 12))} ${circumference}`}
                strokeDashoffset={0}
                strokeLinecap="round"
                style={{
                  cursor: onSelectSegment ? 'pointer' : 'default',
                  filter: `drop-shadow(0 0 8px ${activeSeg.color}88)`,
                  transition: 'stroke-dasharray 0.38s cubic-bezier(0.16, 1, 0.3, 1), stroke 0.2s ease'
                }}
              />
            )}
          </svg>
          <div style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            pointerEvents: 'none',
            textAlign: 'center',
            padding: '0 10px',
            transform: hoveredId ? 'scale(1.06)' : 'scale(1)',
            transition: 'transform 0.22s cubic-bezier(0.16, 1, 0.3, 1)'
          }}>
            <span style={{
              fontSize: '1.25rem',
              fontWeight: 900,
              color: activeSeg ? activeSeg.color : 'var(--text-primary)',
              fontFamily: "'Space Grotesk', 'JetBrains Mono', sans-serif",
              lineHeight: 1.05,
              transition: 'color 0.2s ease'
            }}>
              {animatedPct}%
            </span>
            <span style={{
              fontSize: '0.56rem',
              fontWeight: 800,
              color: activeSeg ? activeSeg.color : 'var(--text-muted)',
              textTransform: 'uppercase',
              letterSpacing: '0.04em',
              marginTop: '3px',
              maxWidth: '72px',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
              transition: 'color 0.2s ease'
            }}>
              {displayLabel}
            </span>
          </div>
        </div>

        {/* Interactive Legend */}
        <div style={{ flex: 1, minWidth: '160px', display: 'flex', flexDirection: 'column', gap: '4px' }}>
          {computed.map(seg => {
            const isHov = hoveredId === seg.id;
            return (
              <div
                key={seg.id}
                onMouseEnter={() => setHoveredId(seg.id)}
                onMouseLeave={() => setHoveredId(null)}
                onClick={() => onSelectSegment?.(seg.id)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '5px 8px',
                  borderRadius: '8px',
                  backgroundColor: isHov ? `${seg.color}16` : 'transparent',
                  borderBottom: '1px solid var(--border-acrylic)',
                  cursor: onSelectSegment ? 'pointer' : 'default',
                  transition: 'background-color 0.18s ease, transform 0.18s ease',
                  transform: isHov ? 'translateX(3px)' : 'none'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                  <span style={{
                    width: '8px',
                    height: '8px',
                    borderRadius: '50%',
                    backgroundColor: seg.color,
                    boxShadow: isHov ? `0 0 8px ${seg.color}` : 'none',
                    flexShrink: 0
                  }} />
                  <span style={{
                    fontSize: '0.76rem',
                    fontWeight: isHov ? 700 : 600,
                    color: 'var(--text-primary)',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis'
                  }}>
                    {seg.label}
                  </span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexShrink: 0, fontFamily: 'JetBrains Mono, monospace' }}>
                  <span style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                    {seg.count}
                  </span>
                  <span style={{ fontSize: '0.71rem', color: 'var(--text-muted)', minWidth: '30px', textAlign: 'right' }}>
                    {seg.pct}%
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export interface WeeklyBarItem {
  day: string;
  count: number;
  activeCount?: number;
  isToday?: boolean;
  detail?: string;
}

interface WeeklyActivityCardProps {
  title: string;
  rightLabel: string;
  days: WeeklyBarItem[];
  selectedDay?: string | null;
  onSelectDay?: (day: string) => void;
}

export const WeeklyActivityCard: React.FC<WeeklyActivityCardProps> = ({
  title,
  rightLabel,
  days,
  selectedDay,
  onSelectDay
}) => {
  const [mounted, setMounted] = useState(false);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  useEffect(() => {
    const id = requestAnimationFrame(() => setMounted(true));
    return () => cancelAnimationFrame(id);
  }, []);

  const maxVal = Math.max(1, ...days.map(d => d.count));
  const hoveredDay = hoveredIdx !== null ? days[hoveredIdx] : null;

  return (
    <div
      className="acrylic-card"
      style={{
        padding: '18px 20px',
        borderRadius: '14px',
        border: '1px solid var(--border-acrylic)',
        boxShadow: '0 4px 18px rgba(0, 0, 0, 0.08), inset 0 1px 0 rgba(255, 255, 255, 0.05)',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        gap: '14px'
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
        <span style={{
          fontSize: '0.73rem',
          fontWeight: 800,
          letterSpacing: '0.05em',
          color: 'var(--text-primary)',
          textTransform: 'uppercase'
        }}>
          {title}
        </span>
        <span style={{
          fontSize: '0.72rem',
          fontWeight: hoveredDay ? 700 : 600,
          color: hoveredDay ? (hoveredDay.isToday || selectedDay === hoveredDay.day ? '#f59e0b' : 'var(--text-primary)') : 'var(--text-muted)',
          transition: 'color 0.18s ease'
        }}>
          {hoveredDay ? (hoveredDay.detail || `${hoveredDay.day} · ${hoveredDay.count}`) : rightLabel}
        </span>
      </div>

      <div style={{
        display: 'grid',
        gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))`,
        gap: '10px',
        alignItems: 'end',
        height: '132px',
        paddingTop: '10px'
      }}>
        {days.map((d, idx) => {
          const trackPct = d.count > 0 ? Math.max(16, Math.round((d.count / maxVal) * 100)) : 10;
          const fillRatio = d.activeCount !== undefined && d.count > 0
            ? Math.max(d.activeCount > 0 ? 12 : 0, Math.round((d.activeCount / d.count) * 100))
            : (d.count > 0 ? 100 : 0);
          const isHov = hoveredIdx === idx;
          const isSelected = selectedDay ? selectedDay === d.day : Boolean(d.isToday);
          const barColor = isSelected ? '#f59e0b' : '#10b981';

          return (
            <button
              type="button"
              key={d.day}
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
              onClick={() => onSelectDay?.(d.day)}
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: '6px',
                height: '100%',
                position: 'relative',
                cursor: onSelectDay ? 'pointer' : 'default',
                background: 'none',
                border: 'none',
                padding: 0
              }}
            >
              <span style={{
                fontSize: '0.69rem',
                fontWeight: isSelected || isHov ? 800 : 600,
                color: isSelected ? '#f59e0b' : isHov ? 'var(--text-primary)' : 'var(--text-muted)',
                fontFamily: 'JetBrains Mono, monospace',
                transition: 'color 0.18s ease, transform 0.18s ease',
                transform: isHov ? 'translateY(-2px)' : 'none'
              }}>
                {d.count}
              </span>

              <div style={{
                flex: 1,
                width: '100%',
                display: 'flex',
                alignItems: 'flex-end',
                justifyContent: 'center'
              }}>
                <div style={{
                  width: '100%',
                  maxWidth: '30px',
                  height: mounted ? `${trackPct}%` : '0%',
                  borderRadius: '8px',
                  backgroundColor: isSelected ? 'rgba(245, 158, 11, 0.22)' : 'var(--bg-canvas-subtle)',
                  border: isSelected ? '1px solid rgba(245, 158, 11, 0.45)' : '1px solid var(--border-acrylic)',
                  display: 'flex',
                  alignItems: 'flex-end',
                  overflow: 'hidden',
                  boxSizing: 'border-box',
                  transform: isHov ? 'scaleY(1.04)' : 'scaleY(1)',
                  transformOrigin: 'bottom',
                  transition: `height 0.65s cubic-bezier(0.16, 1, 0.3, 1) ${idx * 45}ms, transform 0.18s ease, border-color 0.18s ease`
                }}>
                  {fillRatio > 0 && (
                    <div style={{
                      width: '100%',
                      height: mounted ? `${fillRatio}%` : '0%',
                      borderRadius: '6px',
                      backgroundColor: barColor,
                      filter: isHov ? 'brightness(1.12)' : 'none',
                      transition: `height 0.7s cubic-bezier(0.16, 1, 0.3, 1) ${idx * 55}ms, filter 0.18s ease`
                    }} />
                  )}
                </div>
              </div>

              <span style={{
                fontSize: '0.66rem',
                fontWeight: isSelected || isHov ? 800 : 700,
                color: isSelected ? '#f59e0b' : isHov ? 'var(--text-primary)' : 'var(--text-muted)',
                letterSpacing: '0.03em',
                transition: 'color 0.18s ease'
              }}>
                {d.day}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
};

export interface TopBarItem {
  id: string;
  label: string;
  count: number;
  color?: string;
}

interface TopBarsCardProps {
  title: string;
  rightLabel: string;
  items: TopBarItem[];
  defaultColor?: string;
  onSelectItem?: (id: string) => void;
}

export const TopBarsCard: React.FC<TopBarsCardProps> = ({
  title,
  rightLabel,
  items,
  defaultColor = '#f59e0b',
  onSelectItem
}) => {
  const [mounted, setMounted] = useState(false);
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  useEffect(() => {
    const id = requestAnimationFrame(() => setMounted(true));
    return () => cancelAnimationFrame(id);
  }, []);

  const maxCount = Math.max(1, ...items.map(i => i.count));
  const hoveredItem = hoveredId ? items.find(i => i.id === hoveredId) : null;

  return (
    <div
      className="acrylic-card"
      style={{
        padding: '18px 20px',
        borderRadius: '14px',
        border: '1px solid var(--border-acrylic)',
        boxShadow: '0 4px 18px rgba(0, 0, 0, 0.08), inset 0 1px 0 rgba(255, 255, 255, 0.05)',
        display: 'flex',
        flexDirection: 'column',
        gap: '14px'
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
        <span style={{
          fontSize: '0.73rem',
          fontWeight: 800,
          letterSpacing: '0.05em',
          color: 'var(--text-primary)',
          textTransform: 'uppercase'
        }}>
          {title}
        </span>
        <span style={{
          fontSize: '0.72rem',
          fontWeight: hoveredItem ? 700 : 600,
          color: hoveredItem ? (hoveredItem.color || defaultColor) : 'var(--text-muted)',
          transition: 'color 0.18s ease'
        }}>
          {hoveredItem ? `${hoveredItem.label} · ${hoveredItem.count}` : rightLabel}
        </span>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '9px' }}>
        {items.length === 0 ? (
          <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', padding: '20px 0', textAlign: 'center' }}>
            Sin registros disponibles todavía
          </div>
        ) : (
          items.map((item, idx) => {
            const pct = item.count > 0 ? Math.max(8, Math.round((item.count / maxCount) * 100)) : 4;
            const barColor = item.color || defaultColor;
            const isHov = hoveredId === item.id;

            return (
              <div
                key={item.id}
                onMouseEnter={() => setHoveredId(item.id)}
                onMouseLeave={() => setHoveredId(null)}
                onClick={() => onSelectItem?.(item.id)}
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'minmax(95px, 1.2fr) 1.5fr auto',
                  alignItems: 'center',
                  gap: '12px',
                  padding: '2px 4px',
                  borderRadius: '6px',
                  cursor: onSelectItem ? 'pointer' : 'default',
                  backgroundColor: isHov ? 'var(--bg-canvas-subtle)' : 'transparent',
                  transition: 'background-color 0.15s ease'
                }}
              >
                <span style={{
                  fontSize: '0.75rem',
                  fontWeight: isHov ? 700 : 600,
                  color: 'var(--text-primary)',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis'
                }}>
                  {item.label}
                </span>

                <div style={{
                  width: '100%',
                  height: '7px',
                  borderRadius: '999px',
                  backgroundColor: 'var(--bg-canvas-subtle)',
                  overflow: 'hidden'
                }}>
                  <div style={{
                    height: '100%',
                    width: mounted ? `${pct}%` : '0%',
                    borderRadius: '999px',
                    backgroundColor: barColor,
                    filter: isHov ? 'brightness(1.15)' : 'none',
                    transition: `width 0.7s cubic-bezier(0.16, 1, 0.3, 1) ${idx * 55}ms, filter 0.2s ease`
                  }} />
                </div>

                <span style={{
                  fontSize: '0.76rem',
                  fontWeight: 700,
                  color: isHov ? barColor : 'var(--text-secondary)',
                  fontFamily: 'JetBrains Mono, monospace',
                  minWidth: '24px',
                  textAlign: 'right'
                }}>
                  {item.count}
                </span>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};

interface DayFilterBarProps {
  selectedDay: string | null;
  onSelectDay: (day: string | null) => void;
}

const WEEK_DAYS = ['LUN', 'MAR', 'MIE', 'JUE', 'VIE', 'SAB', 'DOM'];
const DAY_INDEX_MAP: Record<string, number> = {
  DOM: 0,
  LUN: 1,
  MAR: 2,
  MIE: 3,
  JUE: 4,
  VIE: 5,
  SAB: 6
};

export function matchesDayOfWeek(isoDate: string | undefined, selectedDay: string | null): boolean {
  if (!selectedDay) return true;
  if (!isoDate) return false;
  const dt = new Date(isoDate);
  if (isNaN(dt.getTime())) return false;
  return dt.getDay() === DAY_INDEX_MAP[selectedDay];
}

export const DayFilterBar: React.FC<DayFilterBarProps> = ({ selectedDay, onSelectDay }) => {
  return (
    <div style={{
      display: 'grid',
      gridTemplateColumns: 'repeat(8, minmax(0, 1fr))',
      gap: '6px',
      padding: '5px',
      borderRadius: '14px',
      backgroundColor: 'var(--bg-acrylic-card)',
      border: '1px solid var(--border-acrylic)',
      boxShadow: '0 2px 10px rgba(0, 0, 0, 0.05)'
    }}>
      <button
        type="button"
        onClick={() => onSelectDay(null)}
        style={{
          padding: '7px 4px',
          borderRadius: '10px',
          border: 'none',
          cursor: 'pointer',
          fontSize: '0.70rem',
          fontWeight: 800,
          letterSpacing: '0.04em',
          backgroundColor: selectedDay === null ? '#f59e0b' : 'transparent',
          color: selectedDay === null ? '#09090b' : 'var(--text-muted)',
          boxShadow: selectedDay === null ? '0 2px 8px rgba(245, 158, 11, 0.35)' : 'none',
          transition: 'all 0.2s cubic-bezier(0.16, 1, 0.3, 1)'
        }}
      >
        TODOS
      </button>
      {WEEK_DAYS.map(day => {
        const active = selectedDay === day;
        return (
          <button
            type="button"
            key={day}
            onClick={() => onSelectDay(active ? null : day)}
            style={{
              padding: '7px 4px',
              borderRadius: '10px',
              border: 'none',
              cursor: 'pointer',
              fontSize: '0.70rem',
              fontWeight: 800,
              letterSpacing: '0.04em',
              backgroundColor: active ? '#f59e0b' : 'transparent',
              color: active ? '#09090b' : 'var(--text-muted)',
              boxShadow: active ? '0 2px 8px rgba(245, 158, 11, 0.35)' : 'none',
              transition: 'all 0.2s cubic-bezier(0.16, 1, 0.3, 1)'
            }}
          >
            {day}
          </button>
        );
      })}
    </div>
  );
};
