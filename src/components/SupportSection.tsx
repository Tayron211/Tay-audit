import React, { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  LayoutDashboard,
  Ticket,
  CheckCircle2,
  Monitor,
  User,
  Sparkles,
  Plus,
  RefreshCw,
  Search,
  FileSpreadsheet,
  Download,
  Copy,
  Check,
  X,
  Terminal
} from 'lucide-react';
import type { SupportTicket, StivieKnowledge, Device } from '../types';
import { api, API_BASE, CLOUD_DEFAULT_URL, getServerClockOffsetMs } from '../services/api';
import { CompactReportCard } from './CompactReportCard';
import { scrollElementIntoView } from '../utils/autoScroll';
import { CustomSelect, type SelectOption } from './CustomSelect';
import { Pagination } from './Pagination';
import { VeyonMonitorGrid } from './VeyonMonitorGrid';
import {
  KpiMiniCard,
  InteractiveDonutCard,
  WeeklyActivityCard,
  TopBarsCard,
  DayFilterBar,
  matchesDayOfWeek
} from './InteractiveCharts';

const TICKET_CATEGORY_OPTIONS: SelectOption[] = [
  { value: 'Pantalla / Proyector', label: 'Pantalla / Proyector' },
  { value: 'Rendimiento / Lentitud', label: 'Rendimiento / Lentitud' },
  { value: 'Red / Internet / WiFi', label: 'Red / Internet / WiFi' },
  { value: 'Impresoras', label: 'Impresoras' },
  { value: 'Software / Programas', label: 'Software / Programas' },
  { value: 'Hardware / Periféricos', label: 'Hardware / Periféricos' },
  { value: 'Accesos / Permisos', label: 'Accesos / Permisos' },
  { value: 'General', label: 'General' }
];

const TICKET_URGENCY_OPTIONS: SelectOption<'baja' | 'media' | 'alta' | 'critica'>[] = [
  { value: 'baja', label: 'Baja', dotColor: 'var(--accent-emerald)' },
  { value: 'media', label: 'Media', dotColor: 'var(--accent-cyan)' },
  { value: 'alta', label: 'Alta', dotColor: 'var(--accent-amber)' },
  { value: 'critica', label: 'Crítica', dotColor: 'var(--accent-rose)' }
];

interface SupportSectionProps {
  tickets: SupportTicket[];
  knowledgeList: StivieKnowledge[];
  devices: Device[];
  onRefresh: () => void;
  onSelectDevice: (device: Device) => void;
  onSwitchToAudit?: () => void;
  serverInfo?: {
    primaryIp?: string;
    primaryUrl?: string;
    ips?: Array<{ address: string; name: string }>;
    hostname?: string;
    isCloud?: boolean;
  } | null;
  effectiveServerUrl?: string;
  initialSubTab?: SupportSubTab;
  onSubTabChange?: (subtab: SupportSubTab) => void;
  targetTicketId?: string | null;
  onClearTargetTicket?: () => void;
  ticketsNavTrigger?: number;
}

export const VALID_SUBTABS = ['tickets', 'remote', 'dashboard'] as const;
export type SupportSubTab = typeof VALID_SUBTABS[number];

export const getInitialSupportSubTab = (): SupportSubTab => {
  if (typeof window !== 'undefined') {
    const params = new URLSearchParams(window.location.search);
    const fromUrl = params.get('subtab') as SupportSubTab;
    if (VALID_SUBTABS.includes(fromUrl)) return fromUrl;
  }
  return 'tickets';
};

export const SupportSection: React.FC<SupportSectionProps> = ({
  tickets,
  knowledgeList: _knowledgeList,
  devices,
  onRefresh,
  onSelectDevice,
  onSwitchToAudit: _onSwitchToAudit,
  serverInfo,
  effectiveServerUrl,
  initialSubTab,
  onSubTabChange,
  targetTicketId,
  onClearTargetTicket,
  ticketsNavTrigger
}) => {
  const [supportSubTab, setSupportSubTab] = useState<SupportSubTab>(() => initialSubTab || getInitialSupportSubTab());
  const [displayedSubTab, setDisplayedSubTab] = useState<SupportSubTab>(() => initialSubTab || getInitialSupportSubTab());
  const [isSubTabFading, setIsSubTabFading] = useState<boolean>(false);

  const selectSupportSubTab = useCallback((nextTab: SupportSubTab) => {
    setSupportSubTab(nextTab);
    onSubTabChange?.(nextTab);
  }, [onSubTabChange]);

  // Sincronizar subtab cuando cambia externamente (ej: clic en "Ver todas", notificación, botón atrás o swipe)
  useEffect(() => {
    if (initialSubTab && initialSubTab !== supportSubTab) {
      setSupportSubTab(initialSubTab);
    }
  }, [initialSubTab]);

  // Transición suave de Fade al desaparecer y aparecer entre apartados de Asistencia TI
  useEffect(() => {
    if (supportSubTab === displayedSubTab) return;
    setIsSubTabFading(true);
    const timer = setTimeout(() => {
      setDisplayedSubTab(supportSubTab);
      requestAnimationFrame(() => {
        setIsSubTabFading(false);
      });
    }, 140);
    return () => clearTimeout(timer);
  }, [supportSubTab, displayedSubTab]);

  // Forzar cambio directo a subpestaña de tickets al presionar "Ver todos los tickets"
  useEffect(() => {
    if (ticketsNavTrigger && ticketsNavTrigger > 0) {
      selectSupportSubTab('tickets');
      setStatusFilter('all');
      setTicketSearchQuery('');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [ticketsNavTrigger, selectSupportSubTab]);

  useEffect(() => {
    localStorage.setItem('tay_audit_support_subtab', supportSubTab);
  }, [supportSubTab]);
  const [statusFilter, setStatusFilter] = useState<'all' | 'abierto' | 'en_progreso' | 'resuelto'>('all');
  const [ticketSearchQuery, setTicketSearchQuery] = useState('');
  const [isRefreshingTickets, setIsRefreshingTickets] = useState(false);

  const handleRefreshTickets = useCallback(async () => {
    if (isRefreshingTickets) return;
    setIsRefreshingTickets(true);
    const minSpinPromise = new Promise(resolve => setTimeout(resolve, 650));
    try {
      await Promise.all([
        Promise.resolve(onRefresh?.()),
        minSpinPromise
      ]);
    } catch {
      await minSpinPromise;
    } finally {
      setIsRefreshingTickets(false);
    }
  }, [isRefreshingTickets, onRefresh]);
  const [actionFeedback, setActionFeedbackState] = useState<string | null>(null);
  const [isFeedbackVisible, setIsFeedbackVisible] = useState<boolean>(false);
  const feedbackFadeOutTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const feedbackUnmountTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const setActionFeedback = useCallback((msg: string | null, durationMs = 2400) => {
    if (!msg) return;
    if (feedbackFadeOutTimerRef.current) clearTimeout(feedbackFadeOutTimerRef.current);
    if (feedbackUnmountTimerRef.current) clearTimeout(feedbackUnmountTimerRef.current);
    setActionFeedbackState(msg);
    requestAnimationFrame(() => {
      setIsFeedbackVisible(true);
    });
    feedbackFadeOutTimerRef.current = setTimeout(() => {
      setIsFeedbackVisible(false);
      feedbackUnmountTimerRef.current = setTimeout(() => {
        setActionFeedbackState(null);
      }, 240);
    }, durationMs);
  }, []);

  useEffect(() => {
    return () => {
      if (feedbackFadeOutTimerRef.current) clearTimeout(feedbackFadeOutTimerRef.current);
      if (feedbackUnmountTimerRef.current) clearTimeout(feedbackUnmountTimerRef.current);
    };
  }, []);

  // Copia y resolución de IP LAN real para PowerShell en estaciones remotas
  const [copiedRemoteCmd, setCopiedRemoteCmd] = useState(false);
  const [localServerInfo, setLocalServerInfo] = useState<{
    primaryIp?: string;
    primaryUrl?: string;
    ips?: Array<{ address: string; name: string }>;
    hostname?: string;
    isCloud?: boolean;
  } | null>(serverInfo || null);

  useEffect(() => {
    if (serverInfo) {
      setLocalServerInfo(serverInfo);
    } else {
      api.getServerInfo().then(setLocalServerInfo).catch(() => { });
    }
  }, [serverInfo]);

  const effectiveLanUrl = useMemo(() => {
    if (effectiveServerUrl && !effectiveServerUrl.includes('localhost') && !effectiveServerUrl.includes('127.0.0.1')) {
      return effectiveServerUrl.replace(/\/+$/, '');
    }
    const info = serverInfo || localServerInfo;
    if (info?.primaryUrl && !info.primaryUrl.includes('localhost') && !info.primaryUrl.includes('127.0.0.1')) {
      return info.primaryUrl.replace(/\/+$/, '');
    }
    if (typeof window !== 'undefined') {
      if (window.location.protocol === 'https:' || window.location.hostname.endsWith('.pages.dev')) {
        return window.location.origin;
      }
      if (info?.primaryIp && info.primaryIp !== '127.0.0.1' && !info.isCloud) {
        return `http://${info.primaryIp}:3001`;
      }
      if (window.location.hostname && window.location.hostname !== 'localhost' && window.location.hostname !== '127.0.0.1') {
        return API_BASE;
      }
    }
    return API_BASE || CLOUD_DEFAULT_URL;
  }, [effectiveServerUrl, serverInfo, localServerInfo]);

  const remotePowerShellCmd = `irm ${effectiveLanUrl}/api/agent/run | iex`;

  const copyRemoteCmd = () => {
    navigator.clipboard.writeText(remotePowerShellCmd);
    setCopiedRemoteCmd(true);
    setTimeout(() => setCopiedRemoteCmd(false), 2000);
  };

  // New ticket creation form state (manual ticket from Support TI panel)
  const [isCreatingTicket, setIsCreatingTicket] = useState(false);
  const [isClosingTicketModal, setIsClosingTicketModal] = useState(false);

  const closeCreateTicketModal = () => {
    if (isClosingTicketModal || !isCreatingTicket) return;
    setIsClosingTicketModal(true);
    setTimeout(() => {
      setIsClosingTicketModal(false);
      setIsCreatingTicket(false);
    }, 200);
  };
  const [createForm, setCreateForm] = useState<{
    deviceId: string;
    hostname: string;
    userName: string;
    category: string;
    description: string;
    urgency: 'baja' | 'media' | 'alta' | 'critica';
  }>({
    deviceId: '',
    hostname: '',
    userName: '',
    category: 'General',
    description: '',
    urgency: 'media'
  });
  const [creatingTicket, setCreatingTicket] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  // Remote Console states (Desacopla la consola de control remoto del inventario general)
  const [remoteFilterMode, setRemoteFilterMode] = useState<'stivie_only' | 'all'>('stivie_only');

  const stivieDevicesCount = useMemo(() =>
    devices.filter(d => ['pc', 'laptop', 'server'].includes(d.deviceType) && Boolean(d.stivieInstalled)).length,
    [devices]
  );
  const allInteractiveCount = useMemo(() =>
    devices.filter(d => ['pc', 'laptop', 'server'].includes(d.deviceType)).length,
    [devices]
  );

  const interactiveDevices = useMemo(() => {
    let candidates = devices.filter(d => ['pc', 'laptop', 'server'].includes(d.deviceType));
    if (remoteFilterMode === 'stivie_only') {
      candidates = candidates.filter(d => Boolean(d.stivieInstalled));
    }
    // Orden estable por nombre: las estaciones no cambian de lugar al reconectarse.
    // La última señal se muestra en cada estación y en el panel de la estación activa.
    return [...candidates].sort((a, b) =>
      (a.hostname || '').localeCompare(b.hostname || '', 'es', { numeric: true, sensitivity: 'base' })
    );
  }, [devices, remoteFilterMode]);
  const [remoteSearch, setRemoteSearch] = useState('');
  const [showStivieInstallerModal, setShowStivieInstallerModal] = useState(false);
  const [remoteLoading, setRemoteLoading] = useState<string | null>(null);
  const [rankingMode, setRankingMode] = useState<'hostname' | 'user'>('hostname');
  const [reconnectNotice, setReconnectNotice] = useState<{ hostname: string; at: number } | null>(null);
  const prevOnlineRef = useRef<Record<string, boolean>>({});

  // Compact card inline expansion state (avoiding modal windows!)
  const [expandedTicketIds, setExpandedTicketIds] = useState<Set<string>>(new Set());

  const toggleExpandTicket = (id: string) => {
    setExpandedTicketIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  // Navegación directa a un ticket específico solicitado externamente (notificaciones)
  useEffect(() => {
    if (targetTicketId) {
      // 1. Asegurar que estamos en la subpestaña de tickets
      setSupportSubTab('tickets');
      // 2. Limpiar filtros de estado y de búsqueda para que no se oculte
      setStatusFilter('all');
      setTicketSearchQuery('');
      // 3. Expandir la tarjeta del ticket
      setExpandedTicketIds(prev => new Set(prev).add(targetTicketId));

      // 4. Desplazamiento suave y efecto de pulso / foco en la tarjeta
      const timer = setTimeout(() => {
        const card = document.getElementById(`ticket-card-${targetTicketId}`);
        if (card) {
          card.scrollIntoView({ behavior: 'smooth', block: 'center' });
          card.style.transition = 'all 0.35s ease';
          card.style.outline = '3px solid var(--accent-primary)';
          card.style.boxShadow = '0 0 26px var(--accent-glow)';
          setTimeout(() => {
            card.style.outline = 'none';
            card.style.boxShadow = 'none';
          }, 3500);
        }
        onClearTargetTicket?.();
      }, 400);

      return () => clearTimeout(timer);
    }
  }, [targetTicketId, onClearTargetTicket]);

  const createTicketFormRef = useRef<HTMLDivElement>(null);

  // Auto-scroll cuando se despliega el formulario de crear ticket
  useEffect(() => {
    if (isCreatingTicket && createTicketFormRef.current) {
      scrollElementIntoView(createTicketFormRef.current, { delay: 60 });
    }
  }, [isCreatingTicket]);

  const [supportSelectedDay, setSupportSelectedDay] = useState<string | null>(null);

  const dayFilteredTickets = useMemo(
    () => (supportSelectedDay ? tickets.filter(t => matchesDayOfWeek(t.createdAt, supportSelectedDay)) : tickets),
    [tickets, supportSelectedDay]
  );

  const dayTicketStates = useMemo(() => {
    const total = dayFilteredTickets.length;
    const abiertos = dayFilteredTickets.filter(t => t.status === 'abierto').length;
    const enProgreso = dayFilteredTickets.filter(t => t.status === 'en_progreso').length;
    const resueltos = dayFilteredTickets.filter(t => t.status === 'resuelto').length;
    const pct = total > 0 ? Math.round((resueltos / total) * 100) : 0;
    return { total, abiertos, enProgreso, resueltos, pct };
  }, [dayFilteredTickets]);

  const weeklySupportDays = useMemo(() => {
    const dayLabels = ['DOM', 'LUN', 'MAR', 'MIE', 'JUE', 'VIE', 'SAB'];
    const ordered = [1, 2, 3, 4, 5, 6, 0];
    const todayDow = new Date().getDay();
    const counts = [0, 0, 0, 0, 0, 0, 0];
    const resolved = [0, 0, 0, 0, 0, 0, 0];
    tickets.forEach(t => {
      const dt = new Date(t.createdAt);
      if (!isNaN(dt.getTime())) {
        const dow = dt.getDay();
        counts[dow] += 1;
        if (t.status === 'resuelto') resolved[dow] += 1;
      }
    });
    return ordered.map(dow => ({
      day: dayLabels[dow],
      count: counts[dow],
      activeCount: resolved[dow],
      isToday: dow === todayDow,
      detail: `${dayLabels[dow]} · ${counts[dow]} · ${resolved[dow]} resueltos`
    }));
  }, [tickets]);

  // Support Dashboard Metrics
  const supportMetrics = useMemo(() => {
    const total = tickets.length;
    const abiertos = tickets.filter(t => t.status === 'abierto').length;
    const enProgreso = tickets.filter(t => t.status === 'en_progreso').length;
    const resueltos = tickets.filter(t => t.status === 'resuelto').length;
    const resolucionPct = total > 0 ? Math.round((resueltos / total) * 100) : 0;

    // Auto-resolved by STIVIE (mentioning STIVIE, DisplaySwitch, or resolved automatically)
    const stivieResolved = tickets.filter(t =>
      t.status === 'resuelto' &&
      (t.solutionNotes?.toLowerCase().includes('stivie') ||
        t.solutionNotes?.toLowerCase().includes('displayswitch') ||
        t.category?.toLowerCase().includes('pantalla'))
    ).length;

    // Relación de reportes según HOSTNAME
    const hostMap: Record<string, {
      hostname: string;
      total: number;
      abiertos: number;
      resueltos: number;
      categories: Record<string, number>;
      users: Set<string>;
      lastTicketDate: string;
    }> = {};

    tickets.forEach(t => {
      const h = t.hostname || 'DESCONOCIDO';
      if (!hostMap[h]) {
        hostMap[h] = {
          hostname: h,
          total: 0,
          abiertos: 0,
          resueltos: 0,
          categories: {},
          users: new Set(),
          lastTicketDate: t.createdAt
        };
      }
      hostMap[h].total += 1;
      if (t.status === 'abierto' || t.status === 'en_progreso') hostMap[h].abiertos += 1;
      if (t.status === 'resuelto') hostMap[h].resueltos += 1;
      hostMap[h].categories[t.category] = (hostMap[h].categories[t.category] || 0) + 1;
      if (t.userName) hostMap[h].users.add(t.userName);
      if (new Date(t.createdAt) > new Date(hostMap[h].lastTicketDate)) {
        hostMap[h].lastTicketDate = t.createdAt;
      }
    });

    const hostRanking = Object.values(hostMap).map(h => {
      // Find device if exists (safe null-check)
      const dev = devices.find(d => Boolean(d?.hostname && h?.hostname && d.hostname.toLowerCase() === h.hostname.toLowerCase()));
      // Top category
      const topCat = Object.entries(h.categories).sort((a, b) => b[1] - a[1])[0]?.[0] || 'General';
      return {
        ...h,
        device: dev,
        topCat,
        primaryUser: Array.from(h.users)[0] || dev?.assignedUser || 'Usuario',
        ipAddress: dev?.ipAddress || 'Dinámica'
      };
    }).sort((a, b) => b.total - a.total);

    // Relación de reportes según NOMBRE DE USUARIO
    const userMap: Record<string, {
      userName: string;
      total: number;
      abiertos: number;
      resueltos: number;
      categories: Record<string, number>;
      hosts: Set<string>;
      lastTicketDate: string;
    }> = {};

    tickets.forEach(t => {
      const u = t.userName || 'Usuario Sin Identificar';
      if (!userMap[u]) {
        userMap[u] = {
          userName: u,
          total: 0,
          abiertos: 0,
          resueltos: 0,
          categories: {},
          hosts: new Set(),
          lastTicketDate: t.createdAt
        };
      }
      userMap[u].total += 1;
      if (t.status === 'abierto' || t.status === 'en_progreso') userMap[u].abiertos += 1;
      if (t.status === 'resuelto') userMap[u].resueltos += 1;
      userMap[u].categories[t.category] = (userMap[u].categories[t.category] || 0) + 1;
      if (t.hostname) userMap[u].hosts.add(t.hostname);
      if (new Date(t.createdAt) > new Date(userMap[u].lastTicketDate)) {
        userMap[u].lastTicketDate = t.createdAt;
      }
    });

    const userRanking = Object.values(userMap).map(u => {
      const topCat = Object.entries(u.categories).sort((a, b) => b[1] - a[1])[0]?.[0] || 'General';
      return {
        ...u,
        topCat,
        primaryHost: Array.from(u.hosts)[0] || 'Varios equipos'
      };
    }).sort((a, b) => b.total - a.total);

    // Desglose por Categoría
    const catMap: Record<string, number> = {};
    tickets.forEach(t => {
      const c = t.category || 'General';
      catMap[c] = (catMap[c] || 0) + 1;
    });

    const categoryBreakdown = Object.entries(catMap).map(([cat, count]) => ({
      name: cat,
      count,
      percent: total > 0 ? Math.round((count / total) * 100) : 0
    })).sort((a, b) => b.count - a.count);

    // Desglose por Urgencia
    const urgencyCounts = {
      critica: tickets.filter(t => t.urgency === 'critica').length,
      alta: tickets.filter(t => t.urgency === 'alta').length,
      media: tickets.filter(t => t.urgency === 'media').length,
      baja: tickets.filter(t => t.urgency === 'baja').length,
    };

    return {
      total,
      abiertos,
      enProgreso,
      resueltos,
      resolucionPct,
      stivieResolved,
      hostRanking,
      userRanking,
      categoryBreakdown,
      urgencyCounts
    };
  }, [tickets, devices]);

  const handleUpdateStatus = async (ticketId: string, status: 'abierto' | 'en_progreso' | 'resuelto', notes?: string) => {
    try {
      await api.updateTicket(ticketId, { status, solutionNotes: notes });
      setActionFeedback(status === 'resuelto' ? 'Ticket resuelto' : 'Estado actualizado');
      onRefresh();
    } catch {
      setActionFeedback('Error al actualizar');
    }
  };

  // Ticker en vivo para evaluar expiración de latidos en tiempo real (cada 2 segundos)
  const [clockTick, setClockTick] = useState<number>(Date.now());
  useEffect(() => {
    if (supportSubTab !== 'remote') return;
    setClockTick(Date.now());
    const timer = setInterval(() => setClockTick(Date.now()), 2000);
    return () => clearInterval(timer);
  }, [supportSubTab]);

  // Auto-refresco en vivo periódico en la Consola Remota solo si la pestaña remota está visible (cada 4 segundos)
  const onRefreshRef = useRef(onRefresh);
  useEffect(() => {
    onRefreshRef.current = onRefresh;
  }, [onRefresh]);

  useEffect(() => {
    if (supportSubTab !== 'remote') return;
    onRefreshRef.current?.();
    const pollTimer = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        onRefreshRef.current?.();
      }
    }, 4000);
    return () => clearInterval(pollTimer);
  }, [supportSubTab]);

  // Detección PRECISA de presencia en línea sincronizada con el reloj del servidor (inmune a desfase de reloj del cliente)
  const isDeviceOnline = useCallback((d: Device | null | undefined): boolean => {
    if (!d || !d.stivieInstalled || !d.lastAgentPing) return false;
    const pingTime = new Date(d.lastAgentPing).getTime();
    if (isNaN(pingTime)) return false;
    const serverNowMs = clockTick + getServerClockOffsetMs();
    const diffSeconds = (serverNowMs - pingTime) / 1000;
    // Considerar en línea si transmitió en los últimos 180s (tolerando hasta -180s si el reloj local está desfasado)
    return diffSeconds >= -180 && diffSeconds <= 180;
  }, [clockTick]);

  // Aviso cuando una estación pasa de desconectada a reconectada (sin mover su posición)
  useEffect(() => {
    if (supportSubTab !== 'remote') return;
    let transitionHostname: string | null = null;
    interactiveDevices.forEach(d => {
      const online = isDeviceOnline(d);
      if (prevOnlineRef.current[d.id] === false && online) transitionHostname = d.hostname;
      prevOnlineRef.current[d.id] = online;
    });
    if (transitionHostname) {
      setReconnectNotice({ hostname: transitionHostname, at: Date.now() });
    }
  }, [devices, supportSubTab]);

  useEffect(() => {
    if (!reconnectNotice) return;
    const t = setTimeout(() => setReconnectNotice(null), 8000);
    return () => clearTimeout(t);
  }, [reconnectNotice]);

  // Vincular o retirar máquina de la consola remota sin tocar el inventario físico
  const handleToggleStivie = async (device: Device, enable: boolean) => {
    try {
      await api.toggleStivieStatus(device.id, enable);
      setActionFeedback(enable
        ? `${device.hostname} vinculada`
        : `${device.hostname} retirada de consola`
      );
      if (onRefresh) onRefresh();
    } catch (err: any) {
      setActionFeedback(err.message || 'Error al actualizar STIVIE');
    }
  };

  // Diagnóstico REAL de conectividad sin simulaciones ni pings falsos
  const [checkingConnection, setCheckingConnection] = useState(false);
  const handleCheckConnection = async (device: Device) => {
    setCheckingConnection(true);
    try {
      const res = await api.checkConnection(device.id);
      if (!device.stivieInstalled) {
        setActionFeedback(`STIVIE no instalado en ${device.hostname}`);
      } else if (res.isStivieActive) {
        setActionFeedback(`${device.hostname} en línea (${res.secondsSinceLastPing ?? 0}s)`);
      } else {
        setActionFeedback(`${device.hostname} sin señal activa`);
      }
      if (onRefresh) onRefresh();
    } catch {
      setActionFeedback('Error al verificar conexión');
    } finally {
      setCheckingConnection(false);
    }
  };

  const handleExecuteRemoteAction = async (device: Device, action: 'restart' | 'shutdown' | 'screen_assist' | 'display_clone' | 'remote_access' | 'launch_stivie' | 'update_stivie') => {
    if (!device.stivieInstalled && action !== 'remote_access' && action !== 'launch_stivie' && action !== 'update_stivie') {
      setActionFeedback(`STIVIE no instalado en ${device.hostname}`);
      return;
    }
    setRemoteLoading(action);
    const pendingTab = (action === 'remote_access' && device.stivieInstalled) ? window.open('about:blank', '_blank') : null;
    try {
      if (action === 'remote_access' && device.stivieInstalled) {
        const sess = await api.createRemoteSession(device.hostname, 'Soporte TI');
        const targetUrl = `${window.location.origin}/?view=remote&session=${encodeURIComponent(sess.sessionId)}`;
        if (pendingTab) {
          pendingTab.location.href = targetUrl;
        } else {
          window.open(targetUrl, '_blank');
        }
        setActionFeedback(`Solicitud enviada a STIVIE en ${device.hostname}. Esperando autorización del usuario...`);
        return;
      }

      await api.triggerRemoteAction(device.id, action, true);
      if (action === 'screen_assist' || action === 'display_clone') {
        setActionFeedback(`Pantalla duplicada en ${device.hostname}`);
      } else if (action === 'remote_access') {
        window.open(api.getRdpDownloadUrl(device.id), '_blank');
        setActionFeedback(`RDP iniciado con ${device.hostname}`);
      } else if (action === 'restart') {
        setActionFeedback(`Reinicio enviado a ${device.hostname}`);
      } else if (action === 'shutdown') {
        setActionFeedback(`Apagado enviado a ${device.hostname}`);
      } else if (action === 'launch_stivie') {
        setActionFeedback(`Iniciando STIVIE en ${device.hostname}`);
      } else if (action === 'update_stivie') {
        setActionFeedback(`Actualizando STIVIE en ${device.hostname}`);
      }
    } catch {
      if (pendingTab) pendingTab.close();
      setActionFeedback('Error en acción remota');
    } finally {
      setRemoteLoading(null);
    }
  };

  const handleDuplicateScreen = async (hostname: string) => {
    try {
      await api.stivieSolveScreen(hostname);
      setActionFeedback(`Duplicación enviada a ${hostname}`);
    } catch {
      setActionFeedback('Error al duplicar pantalla');
    }
  };

  // Create a new support ticket from the IT Support panel (manual creation)
  const handleCreateTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);
    setCreatingTicket(true);
    try {
      await api.createTicket({
        deviceId: createForm.deviceId || undefined,
        hostname: createForm.hostname.trim() || 'DESKTOP-CLIENT',
        userName: createForm.userName.trim() || 'Usuario Local',
        category: createForm.category.trim() || 'General',
        description: createForm.description.trim(),
        urgency: createForm.urgency
      });

      setActionFeedback('Ticket registrado');
      closeCreateTicketModal();
      setCreateForm({ deviceId: '', hostname: '', userName: '', category: 'General', description: '', urgency: 'media' });
      onRefresh();
    } catch (err: any) {
      setCreateError(err.message || 'Error al crear el ticket de atención');
    } finally {
      setCreatingTicket(false);
    }
  };

  const filteredTickets = useMemo(() => {
    return tickets.filter(t => {
      // 1. Filtro por estado
      if (statusFilter !== 'all' && t.status !== statusFilter) return false;

      // 2. Buscador en tiempo real por equipo, usuario, descripción, categoría, solución o ID
      if (ticketSearchQuery.trim()) {
        const q = ticketSearchQuery.toLowerCase().trim();
        const mHost = (t.hostname || '').toLowerCase().includes(q);
        const mUser = (t.userName || '').toLowerCase().includes(q);
        const mDesc = (t.description || '').toLowerCase().includes(q);
        const mCat = (t.category || '').toLowerCase().includes(q);
        const mNotes = (t.solutionNotes || '').toLowerCase().includes(q);
        const mUrgency = (t.urgency || '').toLowerCase().includes(q);
        const mId = (t.id || '').toLowerCase().includes(q);
        return mHost || mUser || mDesc || mCat || mNotes || mUrgency || mId;
      }

      return true;
    });
  }, [tickets, statusFilter, ticketSearchQuery]);

  // Multipagina Numerada para Tickets de Soporte
  const [ticketPage, setTicketPage] = useState(1);
  const [ticketPageSize, setTicketPageSize] = useState(() => {
    if (typeof window !== 'undefined' && window.innerWidth < 768) return 6;
    return 9;
  });

  useEffect(() => {
    setTicketPage(1);
  }, [statusFilter, ticketSearchQuery]);

  const paginatedTickets = useMemo(() => {
    const start = (ticketPage - 1) * ticketPageSize;
    return filteredTickets.slice(start, start + ticketPageSize);
  }, [filteredTickets, ticketPage, ticketPageSize]);

  const handleTicketPageChange = (newPage: number) => {
    setTicketPage(newPage);
    const topEl = document.getElementById('support-tickets-top');
    if (topEl) {
      topEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* Sub-Navigation Strip (Simétrico y Optimizado para Escritorio y Móvil) */}
      <div className="audit-section-header">
        <div className="audit-header-title-group">
          <h2 style={{ fontSize: 'clamp(0.98rem, 3.8vw, 1.12rem)', fontWeight: 800, color: 'var(--text-primary)', margin: 0, letterSpacing: '-0.01em' }}>
            Mesa de Ayuda & Asistencia TI
          </h2>
          <span style={{
            fontSize: '0.70rem',
            padding: '2.5px 8px',
            borderRadius: '6px',
            backgroundColor: supportMetrics.abiertos > 0 ? 'rgba(239, 68, 68, 0.14)' : 'rgba(148, 163, 184, 0.12)',
            border: supportMetrics.abiertos > 0 ? '1px solid rgba(239, 68, 68, 0.35)' : '1px solid var(--border-acrylic)',
            color: supportMetrics.abiertos > 0 ? '#ef4444' : 'var(--text-secondary)',
            fontWeight: 700,
            whiteSpace: 'nowrap',
            flexShrink: 0,
            display: 'inline-flex',
            alignItems: 'center',
            lineHeight: 1.2
          }}>
            {supportMetrics.abiertos} activos
          </span>
        </div>

        {/* Sub-Tabs: Tickets (Primero) -> Control Remoto -> Base STIVIE -> Dashboard (Extremo) */}
        <div className="support-subtabs-container" data-no-swipe="true">
          <button
            type="button"
            onClick={() => selectSupportSubTab('tickets')}
            className={`nav-tab-btn ${supportSubTab === 'tickets' ? 'nav-tab-active' : ''}`}
            style={{ fontSize: '0.74rem', padding: '5px 10px', flexShrink: 0, whiteSpace: 'nowrap', justifyContent: 'center', position: 'relative', borderRadius: '6px' }}
          >
            <Ticket size={13} style={{ flexShrink: 0 }} />
            <span>Tickets ({supportMetrics.abiertos})</span>
            {supportMetrics.abiertos > 0 && (
              <span style={{
                width: '6px',
                height: '6px',
                borderRadius: '50%',
                backgroundColor: '#ef4444',
                position: 'absolute',
                top: '4px',
                right: '4px'
              }} />
            )}
          </button>

          <button
            type="button"
            onClick={() => selectSupportSubTab('remote')}
            className={`nav-tab-btn ${supportSubTab === 'remote' ? 'nav-tab-active' : ''}`}
            style={{ fontSize: '0.74rem', padding: '5px 10px', flexShrink: 0, whiteSpace: 'nowrap', justifyContent: 'center', borderRadius: '6px' }}
          >
            <Monitor size={13} style={{ flexShrink: 0 }} />
            <span className="support-tab-desktop-text">Control Remoto</span>
            <span className="support-tab-mobile-text">Remoto</span>
          </button>

          <button
            type="button"
            onClick={() => selectSupportSubTab('dashboard')}
            className={`nav-tab-btn ${supportSubTab === 'dashboard' ? 'nav-tab-active' : ''}`}
            style={{ fontSize: '0.74rem', padding: '5px 10px', flexShrink: 0, whiteSpace: 'nowrap', justifyContent: 'center', borderRadius: '6px' }}
          >
            <LayoutDashboard size={13} style={{ flexShrink: 0 }} />
            <span className="support-tab-desktop-text">Dashboard</span>
            <span className="support-tab-mobile-text">Dashboard</span>
          </button>
        </div>

        {/* Botón Registrar siempre a la derecha en Asistencia TI */}
        <button
          type="button"
          onClick={() => setIsCreatingTicket(true)}
          className="btn-flat btn-primary audit-register-btn"
          style={{
            padding: '6px 13px',
            fontSize: '0.76rem',
            fontWeight: 800,
            gap: '6px',
            borderRadius: '8px',
            display: 'inline-flex',
            alignItems: 'center',
            boxShadow: '0 2px 8px var(--accent-glow)',
            flexShrink: 0
          }}
          title="Registrar un nuevo ticket de atención"
        >
          <Plus size={14} />
          <span>Registrar</span>
        </button>
      </div>

      {/* Anuncio flotante compacto rojo portaleado al frente de toda la interfaz */}
      {actionFeedback && typeof document !== 'undefined' && createPortal(
        <div
          className="support-feedback-toast"
          style={{
            position: 'fixed',
            background: '#ef4444',
            color: '#ffffff',
            padding: '7px 13px',
            borderRadius: '8px',
            fontWeight: 700,
            fontSize: '0.75rem',
            boxShadow: '0 6px 20px rgba(239, 68, 68, 0.42)',
            border: '1px solid rgba(255, 255, 255, 0.28)',
            zIndex: 10120,
            display: 'inline-flex',
            alignItems: 'center',
            gap: '7px',
            maxWidth: 'min(320px, calc(100vw - 24px))',
            pointerEvents: 'none',
            opacity: isFeedbackVisible ? 1 : 0,
            transform: isFeedbackVisible ? 'translateY(0)' : 'translateY(-6px)',
            transition: 'opacity 0.24s cubic-bezier(0.16, 1, 0.3, 1), transform 0.24s cubic-bezier(0.16, 1, 0.3, 1)'
          }}
        >
          <Sparkles size={13} color="#ffffff" style={{ flexShrink: 0 }} />
          <span style={{ color: '#ffffff', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {actionFeedback}
          </span>
        </div>,
        document.body
      )}

      {/* CONTENEDOR CON TRANSICIÓN SUAVE DE FADE AL APARECER Y DESAPARECER */}
      <div
        className="section-fade-content"
        style={{
          opacity: isSubTabFading ? 0 : 1,
          transition: 'opacity 0.20s cubic-bezier(0.16, 1, 0.3, 1)',
          display: 'flex',
          flexDirection: 'column',
          gap: '20px'
        }}
      >
        {/* VIEW 1: DEDICATED SUPPORT TI DASHBOARD */}
        {displayedSubTab === 'dashboard' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>

            {/* FILTRO INTERACTIVO POR DÍA DE LA SEMANA */}
            <DayFilterBar selectedDay={supportSelectedDay} onSelectDay={setSupportSelectedDay} />

            {/* BARRA DE KPIs COMPACTOS ANIMADOS */}
            <div style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
              gap: '12px'
            }}>
              <KpiMiniCard
                label="Resolución"
                value={`${supportMetrics.resolucionPct}%`}
                subLabel={`${supportMetrics.resueltos}/${supportMetrics.total}`}
                accentColor="#f59e0b"
                progress={supportMetrics.resolucionPct}
                onClick={() => selectSupportSubTab('tickets')}
                delayMs={0}
              />
              <KpiMiniCard
                label="Solucionados"
                value={supportMetrics.resueltos}
                subLabel={`${supportMetrics.resolucionPct}% del total`}
                accentColor="#10b981"
                progress={supportMetrics.resolucionPct}
                onClick={() => selectSupportSubTab('tickets')}
                delayMs={45}
              />
              <KpiMiniCard
                label="Abiertos / Proceso"
                value={`${supportMetrics.abiertos} / ${supportMetrics.enProgreso}`}
                subLabel="Casos activos"
                accentColor="#ef4444"
                progress={supportMetrics.total > 0 ? Math.min(100, Math.round(((supportMetrics.abiertos + supportMetrics.enProgreso) / supportMetrics.total) * 100)) : 0}
                onClick={() => selectSupportSubTab('tickets')}
                delayMs={90}
              />
              <KpiMiniCard
                label="Crítica / Alta"
                value={`${supportMetrics.urgencyCounts.critica} / ${supportMetrics.urgencyCounts.alta}`}
                subLabel="Prioridad alta"
                accentColor="#f97316"
                progress={supportMetrics.total > 0 ? Math.min(100, Math.round(((supportMetrics.urgencyCounts.critica + supportMetrics.urgencyCounts.alta) / supportMetrics.total) * 100)) : 0}
                onClick={() => selectSupportSubTab('tickets')}
                delayMs={135}
              />
              <KpiMiniCard
                label="Auto-STIVIE"
                value={supportMetrics.stivieResolved}
                subLabel="Asistencia automática"
                accentColor="#a855f7"
                progress={supportMetrics.total > 0 ? Math.min(100, Math.round((supportMetrics.stivieResolved / supportMetrics.total) * 100)) : 0}
                onClick={() => selectSupportSubTab('tickets')}
                delayMs={180}
              />
              <KpiMiniCard
                label="Total Tickets"
                value={supportMetrics.total}
                subLabel={`${supportMetrics.urgencyCounts.media} media • ${supportMetrics.urgencyCounts.baja} baja`}
                accentColor="#0ea5e9"
                progress={100}
                onClick={() => selectSupportSubTab('tickets')}
                delayMs={225}
              />
            </div>

            {/* FILA ANALÍTICA INTERACTIVA (DONUT + TICKETS SEMANALES + TOP CATEGORÍAS) */}
            <div style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))',
              gap: '14px'
            }}>
              <InteractiveDonutCard
                title={supportSelectedDay ? `Estados · ${supportSelectedDay}` : 'Estados de Tickets'}
                rightLabel={`${dayTicketStates.total} tickets`}
                centerLabel="Resueltos"
                centerPct={dayTicketStates.pct}
                segments={[
                  { id: 'resuelto', label: 'Solucionados', count: dayTicketStates.resueltos, color: '#10b981' },
                  { id: 'en_progreso', label: 'En Proceso', count: dayTicketStates.enProgreso, color: '#f59e0b' },
                  { id: 'abierto', label: 'Abiertos', count: dayTicketStates.abiertos, color: '#ef4444' }
                ]}
                onSelectSegment={() => selectSupportSubTab('tickets')}
              />
              <WeeklyActivityCard
                title="Incidencias Semanales"
                rightLabel={`${supportMetrics.total} reportes`}
                days={weeklySupportDays}
                selectedDay={supportSelectedDay}
                onSelectDay={(day) => setSupportSelectedDay(prev => (prev === day ? null : day))}
              />
              <TopBarsCard
                title="Top Categorías de Falla"
                rightLabel={`${supportMetrics.categoryBreakdown.length} categorías`}
                items={supportMetrics.categoryBreakdown.slice(0, 6).map(cat => ({
                  id: cat.name,
                  label: cat.name,
                  count: cat.count,
                  color: '#f59e0b'
                }))}
                onSelectItem={() => selectSupportSubTab('tickets')}
              />
            </div>

            {/* UNIFIED CORRELATION METRIC TABLE: HOSTNAME & USER REPORT RELATIONSHIPS (MOBILE RESPONSIVE) */}
            <div className="acrylic-panel" style={{ padding: '16px 18px', borderRadius: '14px', minWidth: 0, width: '100%' }}>
              <div style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '12px',
                marginBottom: '14px',
                paddingBottom: '12px',
                borderBottom: '1px solid var(--border-acrylic)'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <div style={{
                    width: '32px',
                    height: '32px',
                    borderRadius: '8px',
                    background: rankingMode === 'hostname' ? 'rgba(56, 189, 248, 0.15)' : 'rgba(16, 185, 129, 0.15)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: rankingMode === 'hostname' ? 'var(--accent-cyan)' : '#10b981'
                  }}>
                    {rankingMode === 'hostname' ? <Monitor size={17} /> : <User size={17} />}
                  </div>
                  <div>
                    <h3 style={{ fontSize: '0.94rem', fontWeight: 800, color: 'var(--text-primary)', margin: 0 }}>
                      {rankingMode === 'hostname' ? 'Reportes por Estación (Hostname)' : 'Reportes por Usuario'}
                    </h3>
                    <p style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', margin: '2px 0 0 0' }}>
                      {rankingMode === 'hostname' ? 'Equipos con incidencias reportadas en la central' : 'Usuarios que han generado incidencias vía STIVIE'}
                    </p>
                  </div>
                </div>

                {/* Segmented Filter Pills */}
                <div style={{
                  display: 'flex',
                  alignItems: 'center',
                  background: 'rgba(148, 163, 184, 0.12)',
                  padding: '3px',
                  borderRadius: '8px',
                  gap: '4px'
                }}>
                  <button
                    type="button"
                    onClick={() => setRankingMode('hostname')}
                    style={{
                      padding: '5px 12px',
                      borderRadius: '6px',
                      fontSize: '0.72rem',
                      fontWeight: 700,
                      border: 'none',
                      cursor: 'pointer',
                      background: rankingMode === 'hostname' ? 'var(--accent-primary)' : 'transparent',
                      color: rankingMode === 'hostname' ? 'var(--accent-contrast, #000000)' : 'var(--text-secondary)',
                      transition: 'all 0.18s ease'
                    }}
                  >
                    <Monitor size={12} style={{ display: 'inline', marginRight: '5px', verticalAlign: '-1px' }} />
                    Por Estación ({supportMetrics.hostRanking.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setRankingMode('user')}
                    style={{
                      padding: '5px 12px',
                      borderRadius: '6px',
                      fontSize: '0.72rem',
                      fontWeight: 700,
                      border: 'none',
                      cursor: 'pointer',
                      background: rankingMode === 'user' ? 'var(--accent-primary)' : 'transparent',
                      color: rankingMode === 'user' ? 'var(--accent-contrast, #000000)' : 'var(--text-secondary)',
                      transition: 'all 0.18s ease'
                    }}
                  >
                    <User size={12} style={{ display: 'inline', marginRight: '5px', verticalAlign: '-1px' }} />
                    Por Usuario ({supportMetrics.userRanking.length})
                  </button>
                </div>
              </div>

              {/* List Rows */}
              {rankingMode === 'hostname' ? (
                supportMetrics.hostRanking.length === 0 ? (
                  <div style={{ textAlign: 'center', padding: '24px', color: 'var(--text-secondary)', fontSize: '0.78rem' }}>
                    No hay reportes de equipos registrados todavía.
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', width: '100%', minWidth: 0 }}>
                    {supportMetrics.hostRanking.slice(0, 8).map((h, idx) => {
                      const resPct = h.total > 0 ? Math.round((h.resueltos / h.total) * 100) : 0;
                      return (
                        <div
                          key={h.hostname}
                          style={{
                            borderBottom: idx < Math.min(supportMetrics.hostRanking.length, 8) - 1 ? '1px solid var(--border-acrylic)' : 'none',
                            padding: '10px 4px',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: '10px',
                            width: '100%',
                            minWidth: 0
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0, flex: 1, overflow: 'hidden' }}>
                            <div style={{
                              width: '22px',
                              height: '22px',
                              borderRadius: '6px',
                              background: idx === 0 ? 'rgba(239, 68, 68, 0.15)' : 'rgba(148, 163, 184, 0.1)',
                              color: idx === 0 ? '#ef4444' : 'var(--text-secondary)',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              fontSize: '0.7rem',
                              fontWeight: 800,
                              flexShrink: 0
                            }}>
                              #{idx + 1}
                            </div>

                            <div style={{ minWidth: 0, flex: 1, overflow: 'hidden' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', overflow: 'hidden' }}>
                                <span style={{ fontWeight: 800, color: 'var(--text-primary)', fontFamily: 'monospace', fontSize: '0.8rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                  {h.hostname}
                                </span>
                                <span style={{
                                  fontSize: '0.6rem',
                                  padding: '1px 5px',
                                  borderRadius: '4px',
                                  backgroundColor: 'rgba(148, 163, 184, 0.12)',
                                  color: 'var(--accent-primary)',
                                  fontWeight: 700,
                                  whiteSpace: 'nowrap',
                                  flexShrink: 0
                                }}>
                                  {h.topCat}
                                </span>
                              </div>
                              <div style={{ fontSize: '0.68rem', color: 'var(--text-secondary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                {h.primaryUser} • <span style={{ fontFamily: 'monospace', color: 'var(--accent-cyan)' }}>{h.ipAddress}</span>
                              </div>
                            </div>
                          </div>

                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0, textAlign: 'right' }}>
                            <div>
                              <div style={{ fontSize: '0.78rem', fontWeight: 800, color: 'var(--text-primary)', whiteSpace: 'nowrap' }}>
                                {h.total} {h.total === 1 ? 'caso' : 'casos'}
                              </div>
                              <div style={{
                                fontSize: '0.62rem',
                                color: h.abiertos > 0 ? '#ef4444' : '#10b981',
                                fontWeight: 700,
                                whiteSpace: 'nowrap'
                              }}>
                                {h.abiertos > 0 ? `${h.abiertos} activos` : '100% resuelto'}
                              </div>
                            </div>

                            <div style={{ width: '38px', height: '5px', borderRadius: '3px', backgroundColor: 'rgba(148, 163, 184, 0.15)', overflow: 'hidden', flexShrink: 0 }} title={`${resPct}% resuelto`}>
                              <div style={{
                                width: `${resPct}%`,
                                height: '100%',
                                backgroundColor: resPct === 100 ? '#10b981' : 'var(--accent-primary)',
                                transition: 'width 0.3s ease'
                              }} />
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )
              ) : (
                supportMetrics.userRanking.length === 0 ? (
                  <div style={{ textAlign: 'center', padding: '24px', color: 'var(--text-secondary)', fontSize: '0.78rem' }}>
                    No hay reportes de usuarios registrados todavía.
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', width: '100%', minWidth: 0 }}>
                    {supportMetrics.userRanking.slice(0, 8).map((u, idx) => {
                      const resPct = u.total > 0 ? Math.round((u.resueltos / u.total) * 100) : 0;
                      return (
                        <div
                          key={u.userName}
                          style={{
                            borderBottom: idx < Math.min(supportMetrics.userRanking.length, 8) - 1 ? '1px solid var(--border-acrylic)' : 'none',
                            padding: '10px 4px',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: '10px',
                            width: '100%',
                            minWidth: 0
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0, flex: 1, overflow: 'hidden' }}>
                            <div style={{
                              width: '22px',
                              height: '22px',
                              borderRadius: '6px',
                              background: 'rgba(148, 163, 184, 0.1)',
                              color: 'var(--text-secondary)',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              fontSize: '0.7rem',
                              fontWeight: 800,
                              flexShrink: 0
                            }}>
                              #{idx + 1}
                            </div>

                            <div style={{ minWidth: 0, flex: 1, overflow: 'hidden' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', overflow: 'hidden' }}>
                                <span style={{ fontWeight: 800, color: 'var(--text-primary)', fontSize: '0.8rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                  {u.userName}
                                </span>
                                <span style={{
                                  fontSize: '0.6rem',
                                  padding: '1px 5px',
                                  borderRadius: '4px',
                                  backgroundColor: 'rgba(148, 163, 184, 0.12)',
                                  color: 'var(--accent-secondary, var(--accent-primary))',
                                  fontWeight: 700,
                                  whiteSpace: 'nowrap',
                                  flexShrink: 0
                                }}>
                                  {u.topCat}
                                </span>
                              </div>
                              <div style={{ fontSize: '0.68rem', color: 'var(--text-secondary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                Estación: <span style={{ fontFamily: 'monospace', color: 'var(--accent-primary)' }}>{u.primaryHost}</span>
                              </div>
                            </div>
                          </div>

                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0, textAlign: 'right' }}>
                            <div>
                              <div style={{ fontSize: '0.78rem', fontWeight: 800, color: 'var(--text-primary)', whiteSpace: 'nowrap' }}>
                                {u.total} {u.total === 1 ? 'caso' : 'casos'}
                              </div>
                              <div style={{
                                fontSize: '0.62rem',
                                color: u.abiertos > 0 ? '#ef4444' : '#10b981',
                                fontWeight: 700,
                                whiteSpace: 'nowrap'
                              }}>
                                {u.abiertos > 0 ? `${u.abiertos} activos` : '100% resuelto'}
                              </div>
                            </div>

                            <div style={{ width: '38px', height: '5px', borderRadius: '3px', backgroundColor: 'rgba(148, 163, 184, 0.15)', overflow: 'hidden', flexShrink: 0 }} title={`${resPct}% resuelto`}>
                              <div style={{
                                width: `${resPct}%`,
                                height: '100%',
                                backgroundColor: resPct === 100 ? '#10b981' : 'var(--accent-primary)',
                                transition: 'width 0.3s ease'
                              }} />
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )
              )}
            </div>

          </div>
        )}

        {/* VIEW 2: TICKET STREAM & RESOLUTION DESK */}
        {displayedSubTab === 'tickets' && (
          <div id="support-tickets-top" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            {/* Search & Filter Bar */}
            <div className="acrylic-panel" style={{
              padding: '12px 16px',
              display: 'flex',
              flexDirection: 'column',
              gap: '12px'
            }}>
              {/* Buscador de Tickets en Tiempo Real + Botón Icono Excel Aislado */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', width: '100%' }}>
                <div style={{ position: 'relative', flex: 1, minWidth: 0, display: 'flex', alignItems: 'center' }}>
                  <Search
                    size={15}
                    color="var(--accent-primary)"
                    style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }}
                  />
                  <input
                    type="text"
                    placeholder="Buscar ticket por equipo, usuario reportante, categoría, problema o ID..."
                    value={ticketSearchQuery}
                    onChange={(e) => setTicketSearchQuery(e.target.value)}
                    className="form-input"
                    style={{
                      paddingLeft: '36px',
                      paddingRight: ticketSearchQuery ? '38px' : '14px',
                      height: '36px',
                      fontSize: '0.80rem',
                      width: '100%',
                      borderRadius: '8px'
                    }}
                  />
                  {ticketSearchQuery && (
                    <button
                      type="button"
                      onClick={() => setTicketSearchQuery('')}
                      className="btn-flat"
                      style={{
                        position: 'absolute',
                        right: '5px',
                        top: '5px',
                        bottom: '5px',
                        padding: '0 7px',
                        fontSize: '0.72rem',
                        borderRadius: '5px',
                        color: 'var(--text-muted)'
                      }}
                      title="Limpiar búsqueda"
                    >
                      <X size={13} />
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => window.open(api.getSupportExcelDownloadUrl(), '_blank')}
                  className="btn-flat btn-excel"
                  style={{
                    width: '36px',
                    height: '36px',
                    minWidth: '36px',
                    padding: 0,
                    borderRadius: '8px',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0
                  }}
                  title="Exportar base completa de reportes y tickets a Excel (.xlsx)"
                  aria-label="Exportar reportes a Excel"
                >
                  <FileSpreadsheet size={16} />
                </button>
              </div>

              {/* Controles de Filtros de Estado y Acciones */}
              <div className="support-tickets-controls-row">
                <div className="support-tickets-status-grid">
                  {[
                    { id: 'all', label: `Todos (${supportMetrics.total})` },
                    { id: 'abierto', label: `Abiertos (${supportMetrics.abiertos})` },
                    { id: 'en_progreso', label: `En Progreso (${supportMetrics.enProgreso})` },
                    { id: 'resuelto', label: `Resueltos (${supportMetrics.resueltos})` },
                  ].map(f => (
                    <button
                      key={f.id}
                      onClick={() => setStatusFilter(f.id as any)}
                      className={`btn-flat ${statusFilter === f.id ? 'btn-primary' : ''}`}
                      style={{
                        padding: '6px 12px',
                        fontSize: '0.74rem',
                        fontWeight: 700,
                        backgroundColor: statusFilter === f.id ? 'var(--accent-primary)' : 'transparent',
                        color: statusFilter === f.id ? 'var(--accent-contrast, #000000)' : 'var(--text-secondary)',
                        borderColor: statusFilter === f.id ? 'var(--accent-primary)' : 'var(--border-acrylic)',
                        boxShadow: 'none'
                      }}
                    >
                      {f.label}
                    </button>
                  ))}

                  {ticketSearchQuery.trim() && (
                    <span style={{ fontSize: '0.72rem', color: 'var(--accent-primary)', fontWeight: 600, marginLeft: '6px', gridColumn: '1 / -1' }}>
                      {filteredTickets.length} {filteredTickets.length === 1 ? 'coincidencia' : 'coincidencias'}
                    </span>
                  )}
                </div>

                <div className="support-tickets-actions-row">
                  <button
                    type="button"
                    disabled={isRefreshingTickets}
                    onClick={handleRefreshTickets}
                    className="btn-flat"
                    style={{
                      padding: '6px 12px',
                      fontSize: '0.74rem',
                      borderColor: isRefreshingTickets ? 'var(--accent-primary)' : undefined,
                      color: isRefreshingTickets ? 'var(--accent-primary)' : undefined,
                      transition: 'all 0.2s cubic-bezier(0.16, 1, 0.3, 1)'
                    }}
                    title="Actualizar tickets en vivo"
                  >
                    <RefreshCw size={14} className={isRefreshingTickets ? 'spin-fast' : ''} />
                    <span>{isRefreshingTickets ? 'Actualizando...' : 'Actualizar'}</span>
                  </button>
                </div>
              </div>
            </div>

            {/* MODAL WINDOW: CREAR NUEVO TICKET DE ATENCION AL USUARIO */}
            {(isCreatingTicket || isClosingTicketModal) && typeof document !== 'undefined' && createPortal(
              <div
                className={`modal-backdrop-acrylic ${isClosingTicketModal ? 'closing' : ''}`}
                style={{ zIndex: 10000, padding: '16px' }}
              >
                <div
                  className={`modal-window-acrylic ${isClosingTicketModal ? 'closing' : ''}`}
                  style={{
                    width: '100%',
                    maxWidth: '580px',
                    maxHeight: '92vh',
                    display: 'flex',
                    flexDirection: 'column',
                    overflow: 'hidden',
                    borderRadius: '20px'
                  }}
                >
                  {/* Header Fijo */}
                  <div
                    className="modal-header-acrylic"
                    style={{
                      padding: '16px 20px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      flexShrink: 0
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                      <div style={{
                        width: '38px',
                        height: '38px',
                        borderRadius: '10px',
                        background: 'var(--accent-primary)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        color: 'var(--accent-contrast, #000000)',
                        flexShrink: 0
                      }}>
                        <Plus size={20} />
                      </div>
                      <div>
                        <h3 style={{ fontSize: '1.05rem', fontWeight: 800, color: 'var(--text-primary)', margin: 0 }}>
                          Nuevo Ticket de Atención al Usuario
                        </h3>
                        <p style={{ fontSize: '0.74rem', color: 'var(--text-secondary)', margin: '2px 0 0 0' }}>
                          Registra una incidencia de soporte técnico en tiempo real.
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={closeCreateTicketModal}
                      aria-label="Cerrar ventana"
                      title="Cerrar ventana"
                      className="modal-close-btn"
                    >
                      <X size={18} strokeWidth={2.4} />
                    </button>
                  </div>

                  {/* Formulario que contiene cuerpo scrollable y pie fijo */}
                  <form onSubmit={handleCreateTicket} style={{
                    display: 'flex',
                    flexDirection: 'column',
                    flex: 1,
                    minHeight: 0,
                    overflow: 'hidden'
                  }}>
                    {/* Cuerpo Scrollable con Inercia Táctil */}
                    <div
                      className="modal-body-scrollable"
                      style={{
                        padding: '18px 20px',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '14px',
                        flex: 1,
                        overflowY: 'auto'
                      }}
                    >
                      {createError && (
                        <div style={{ padding: '10px 14px', background: 'rgba(239, 68, 68, 0.12)', border: '1px solid rgba(239, 68, 68, 0.28)', borderRadius: '8px', color: '#f87171', fontSize: '0.78rem' }}>
                          {createError}
                        </div>
                      )}

                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
                        <div>
                          <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '6px' }}>
                            Equipo / Hostname *
                          </label>
                          <input
                            required
                            value={createForm.hostname}
                            onChange={(e) => setCreateForm({ ...createForm, hostname: e.target.value })}
                            placeholder="PC-CONTAB-01"
                            className="form-input"
                            style={{ width: '100%', height: '38px' }}
                          />
                        </div>
                        <div>
                          <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '6px' }}>
                            Usuario Reporta *
                          </label>
                          <input
                            required
                            value={createForm.userName}
                            onChange={(e) => setCreateForm({ ...createForm, userName: e.target.value })}
                            placeholder="Ej: Arianny García"
                            className="form-input"
                            style={{ width: '100%', height: '38px' }}
                          />
                        </div>
                      </div>

                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
                        <div>
                          <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '6px' }}>
                            Categoría
                          </label>
                          <CustomSelect
                            value={createForm.category}
                            onChange={(val) => setCreateForm({ ...createForm, category: val })}
                            options={TICKET_CATEGORY_OPTIONS}
                          />
                        </div>
                        <div>
                          <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '6px' }}>
                            Urgencia
                          </label>
                          <CustomSelect<'baja' | 'media' | 'alta' | 'critica'>
                            value={createForm.urgency}
                            onChange={(val) => setCreateForm({ ...createForm, urgency: val })}
                            options={TICKET_URGENCY_OPTIONS}
                          />
                        </div>
                      </div>

                      <div>
                        <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '6px' }}>
                          Descripción de la incidencia *
                        </label>
                        <textarea
                          required
                          rows={3}
                          value={createForm.description}
                          onChange={(e) => setCreateForm({ ...createForm, description: e.target.value })}
                          placeholder="¿Qué está sucediendo? Describe el problema para que el equipo de TI pueda atenderlo."
                          className="form-input"
                          style={{ width: '100%', minHeight: '88px', resize: 'vertical' }}
                        />
                      </div>

                    </div>

                    {/* Pie Fijo Acrylic */}
                    <div
                      className="modal-footer-acrylic"
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'flex-end',
                        gap: '10px',
                        padding: '12px 20px',
                        flexShrink: 0
                      }}
                    >
                      <button
                        type="button"
                        onClick={closeCreateTicketModal}
                        className="btn-flat"
                        style={{ padding: '8px 18px', fontSize: '0.80rem' }}
                      >
                        Cancelar
                      </button>
                      <button
                        type="submit"
                        disabled={creatingTicket}
                        className="btn-flat btn-primary"
                        style={{ padding: '8px 20px', fontSize: '0.80rem', fontWeight: 700, gap: '6px' }}
                      >
                        {creatingTicket ? (
                          <>
                            <RefreshCw size={14} className="spin-fast" />
                            <span>Creando...</span>
                          </>
                        ) : (
                          <>
                            <Plus size={14} />
                            <span>Crear Ticket de Atención</span>
                          </>
                        )}
                      </button>
                    </div>
                  </form>
                </div>
              </div>,
              document.body
            )}

            {/* Ticket Cards List */}
            {filteredTickets.length === 0 ? (
              <div className="acrylic-panel" style={{ textAlign: 'center', padding: '50px 20px' }}>
                {ticketSearchQuery.trim() ? (
                  <>
                    <Search size={36} color="var(--accent-primary)" style={{ margin: '0 auto 12px', opacity: 0.7 }} />
                    <h3 style={{ fontSize: '1.1rem', color: 'var(--text-primary)', marginBottom: '6px' }}>
                      No se encontraron tickets para "{ticketSearchQuery}"
                    </h3>
                    <p style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginBottom: '14px' }}>
                      Prueba buscando con otros términos, por hostname, usuario, ID o descripción.
                    </p>
                    <button
                      type="button"
                      onClick={() => setTicketSearchQuery('')}
                      className="btn-flat btn-primary"
                      style={{ padding: '6px 14px', fontSize: '0.74rem', margin: '0 auto' }}
                    >
                      Limpiar Búsqueda
                    </button>
                  </>
                ) : (
                  <>
                    <CheckCircle2 size={40} color="#10b981" style={{ margin: '0 auto 12px' }} />
                    <h3 style={{ fontSize: '1.2rem', color: 'var(--text-primary)', marginBottom: '6px' }}>
                      No hay incidencias en esta bandeja
                    </h3>
                    <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                      Todos los casos bajo este filtro han sido atendidos correctamente.
                    </p>
                  </>
                )}
              </div>
            ) : (
              <>
                <div className="report-recuadros-grid" style={{
                  gap: '16px',
                  paddingBottom: '40px'
                }}>
                  {paginatedTickets.map(ticket => (
                    <CompactReportCard
                      key={ticket.id}
                      ticket={ticket}
                      devices={devices}
                      isExpanded={expandedTicketIds.has(ticket.id)}
                      onToggleExpand={() => toggleExpandTicket(ticket.id)}
                      onUpdateStatus={handleUpdateStatus}
                      onDuplicateScreen={handleDuplicateScreen}
                      onSelectDevice={onSelectDevice}
                    />
                  ))}
                </div>

                {/* Controles de Navegación Multipágina Numerada para Tickets */}
                <Pagination
                  currentPage={ticketPage}
                  totalItems={filteredTickets.length}
                  pageSize={ticketPageSize}
                  onPageChange={handleTicketPageChange}
                  itemName="reportes"
                  pageSizeOptions={[6, 9, 18, 36]}
                  onPageSizeChange={(newSize) => {
                    setTicketPageSize(newSize);
                    setTicketPage(1);
                  }}
                />
              </>
            )}
          </div>
        )}

        {/* VIEW: CONSOLA UNIFICADA DE SOPORTE Y CONTROL REMOTO TI (1-CLIC) */}
        {displayedSubTab === 'remote' && (
          <div className="acrylic-panel remote-console-panel" style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>

            {/* Header Bar (100% Responsive on Mobile and Tablets) */}
            <div className="remote-console-header">
              <div className="remote-console-title-group">
                <div style={{
                  width: '42px',
                  height: '42px',
                  minWidth: '42px',
                  minHeight: '42px',
                  aspectRatio: '1 / 1',
                  borderRadius: '10px',
                  background: 'var(--accent-primary)',
                  color: 'var(--accent-contrast, #000000)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  boxShadow: '0 4px 16px var(--accent-glow)',
                  flexShrink: 0
                }}>
                  <Monitor size={22} color="var(--accent-contrast, #000000)" />
                </div>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <h3 style={{ fontSize: 'clamp(1rem, 2.5vw, 1.2rem)', fontWeight: 800, color: 'var(--text-primary)', margin: 0, lineHeight: 1.25 }}>
                    Consola de Soporte y Control Remoto TI
                  </h3>
                  <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', margin: '4px 0 0 0', lineHeight: 1.35 }}>
                    Acciones administrativas nativas en 1-clic (Duplicar pantalla, RDP, Reinicio, Apagado) sin interrumpir al usuario.
                  </p>
                </div>
              </div>

              <div className="remote-console-search-group" style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <div className="remote-console-search-box">
                  <Search size={15} color="var(--text-muted)" style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)' }} />
                  <input
                    type="text"
                    value={remoteSearch}
                    onChange={(e) => setRemoteSearch(e.target.value)}
                    placeholder="Buscar PC por nombre, usuario o IP..."
                    className="form-input"
                    style={{ paddingLeft: '34px', height: '38px', fontSize: '0.8rem', width: '100%', boxSizing: 'border-box' }}
                  />
                </div>
              </div>
            </div>

            <VeyonMonitorGrid
              devices={devices}
              tickets={tickets}
              isDeviceOnline={isDeviceOnline}
              onConnectRemote={(dev) => handleExecuteRemoteAction(dev, 'remote_access')}
              onNotify={(msg) => setActionFeedback(msg)}
              searchQuery={remoteSearch}
              remoteFilterMode={remoteFilterMode}
              onChangeFilterMode={setRemoteFilterMode}
              stivieCount={stivieDevicesCount}
              allCount={allInteractiveCount}
              onOpenInstaller={() => setShowStivieInstallerModal(true)}
              onSelectDeviceDetails={onSelectDevice}
              onCheckConnection={handleCheckConnection}
              onRemoteAction={(dev, act) => handleExecuteRemoteAction(dev, act)}
              onToggleStivie={handleToggleStivie}
              checkingConnection={checkingConnection}
              remoteLoading={remoteLoading}
            />

            {showStivieInstallerModal && createPortal(
              <div
                className="modal-backdrop-acrylic"
                style={{ zIndex: 10050, padding: '16px' }}
                onClick={() => setShowStivieInstallerModal(false)}
              >
                <div
                  className="modal-window-acrylic"
                  style={{ width: '100%', maxWidth: '560px', padding: '22px', borderRadius: '18px', display: 'flex', flexDirection: 'column', gap: '14px' }}
                  onClick={e => e.stopPropagation()}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                      <div style={{ width: '34px', height: '34px', borderRadius: '9px', background: 'rgba(56, 189, 248, 0.14)', color: 'var(--accent-cyan)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        <Download size={18} />
                      </div>
                      <div>
                        <h4 style={{ margin: 0, fontSize: '0.96rem', fontWeight: 800, color: 'var(--text-primary)' }}>Instalar STIVIE en Equipo Cliente</h4>
                        <span style={{ fontSize: '0.72rem', color: 'var(--text-secondary)' }}>Conecta cualquier PC al Mosaico en tiempo real</span>
                      </div>
                    </div>
                    <button type="button" onClick={() => setShowStivieInstallerModal(false)} className="modal-close-btn" aria-label="Cerrar">
                      <X size={16} />
                    </button>
                  </div>

                  <div style={{ padding: '12px 14px', borderRadius: '10px', background: 'var(--bg-canvas-subtle)', border: '1px solid var(--border-acrylic)', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.7rem', fontWeight: 700, color: 'var(--accent-primary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                      <Terminal size={13} />
                      <span>Opción 1: Comando Directo en PowerShell</span>
                    </div>
                    <code style={{ fontFamily: 'Consolas, monospace', fontSize: '0.8rem', color: 'var(--text-primary)', wordBreak: 'break-all' }}>
                      {remotePowerShellCmd}
                    </code>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
                      <span style={{ fontSize: '0.69rem', color: 'var(--text-muted)' }}>Servidor: {effectiveLanUrl}</span>
                      <button type="button" onClick={copyRemoteCmd} className="btn-flat" style={{ fontSize: '0.74rem', padding: '5px 11px' }}>
                        {copiedRemoteCmd ? <Check size={13} color="#10b981" /> : <Copy size={13} />}
                        <span>{copiedRemoteCmd ? '¡Copiado!' : 'Copiar Comando'}</span>
                      </button>
                    </div>
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                    <span style={{ fontSize: '0.74rem', color: 'var(--text-secondary)' }}>Opción 2: Descargar instalador automático (.bat)</span>
                    <a
                      href={api.getStivieInstallerUrl(effectiveLanUrl)}
                      download="stivie-installer.bat"
                      className="btn-flat btn-primary"
                      style={{ fontSize: '0.76rem', padding: '7px 14px', textDecoration: 'none', fontWeight: 700 }}
                    >
                      <Download size={14} />
                      <span>Descargar stivie-installer.bat</span>
                    </a>
                  </div>
                </div>
              </div>,
              document.body
            )}
          </div>
        )}
      </div>
    </div>
  );
};
