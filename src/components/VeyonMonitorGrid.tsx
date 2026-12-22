import React, { useEffect, useMemo, useState, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  Monitor,
  ScreenShare,
  Power,
  RotateCw,
  Edit3,
  Check,
  X,
  Eye,
  EyeOff,
  AlertTriangle,
  CheckSquare,
  Square,
  FolderPlus,
  Layers,
  RefreshCw,
  Play,
  ExternalLink,
  Activity,
  CheckCircle2,
  Clock
} from 'lucide-react';
import type { Device, SupportTicket } from '../types';
import { api } from '../services/api';
import { CustomSelect } from './CustomSelect';

interface VeyonMonitorGridProps {
  devices: Device[];
  tickets: SupportTicket[];
  isDeviceOnline: (d: Device) => boolean;
  onConnectRemote: (device: Device) => void;
  onNotify: (msg: string) => void;
  searchQuery?: string;
  remoteFilterMode?: 'stivie_only' | 'all';
  onChangeFilterMode?: (mode: 'stivie_only' | 'all') => void;
  stivieCount?: number;
  allCount?: number;
  onSelectDeviceDetails?: (device: Device) => void;
  onCheckConnection?: (device: Device) => void;
  onRemoteAction?: (device: Device, action: 'update_stivie' | 'launch_stivie') => void;
  onToggleStivie?: (device: Device, enable: boolean) => void;
  onUpdateTicketStatus?: (ticketId: string, status: 'abierto' | 'en_progreso' | 'resuelto', notes?: string) => Promise<void>;
  checkingConnection?: boolean;
  remoteLoading?: string | null;
}

export const VeyonMonitorGrid: React.FC<VeyonMonitorGridProps> = ({
  devices,
  tickets,
  isDeviceOnline,
  onConnectRemote,
  onNotify,
  searchQuery = '',
  remoteFilterMode = 'stivie_only',
  onChangeFilterMode,
  stivieCount,
  allCount,
  onSelectDeviceDetails,
  onCheckConnection,
  onRemoteAction,
  onToggleStivie,
  onUpdateTicketStatus,
  checkingConnection = false,
  remoteLoading = null
}) => {
  const [prefs, setPrefs] = useState<Record<string, { customName: string; categoryGroup: string }>>({});
  const [activeCategory, setActiveCategory] = useState<string>('ALL');
  const [multiSelectMode, setMultiSelectMode] = useState<boolean>(false);
  const [selectedHosts, setSelectedHosts] = useState<Set<string>>(new Set());
  const [liveMonitor, setLiveMonitor] = useState<boolean>(false);
  const [thumbs, setThumbs] = useState<Record<string, { img: string; ts: number }>>({});
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [editingHost, setEditingHost] = useState<string | null>(null);
  const [closingEditModal, setClosingEditModal] = useState<boolean>(false);
  const [ticketsModalHost, setTicketsModalHost] = useState<string | null>(null);
  const [closingTicketsModal, setClosingTicketsModal] = useState<boolean>(false);
  const [resolvingTicketId, setResolvingTicketId] = useState<string | null>(null);
  const [ticketSolutionText, setTicketSolutionText] = useState<string>('');
  const [ticketActionBusyId, setTicketActionBusyId] = useState<string | null>(null);
  const [hoveredHost, setHoveredHost] = useState<string | null>(null);
  const [mounted, setMounted] = useState<boolean>(false);

  useEffect(() => {
    const id = requestAnimationFrame(() => setMounted(true));
    return () => cancelAnimationFrame(id);
  }, []);

  const closeEditModal = () => {
    if (closingEditModal || !editingHost) return;
    setClosingEditModal(true);
    setTimeout(() => {
      setClosingEditModal(false);
      setEditingHost(null);
    }, 190);
  };

  const closeTicketsModal = () => {
    if (closingTicketsModal || !ticketsModalHost) return;
    setClosingTicketsModal(true);
    setTimeout(() => {
      setClosingTicketsModal(false);
      setTicketsModalHost(null);
      setResolvingTicketId(null);
      setTicketSolutionText('');
    }, 190);
  };

  const modalHostTickets = useMemo(() => {
    if (!ticketsModalHost) return [];
    const target = ticketsModalHost.toUpperCase();
    return tickets
      .filter(t => t.status !== 'resuelto' && (t.hostname || '').toUpperCase() === target)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [tickets, ticketsModalHost]);

  const handleModalTicketAction = async (ticketId: string, status: 'en_progreso' | 'resuelto', notes?: string) => {
    setTicketActionBusyId(ticketId);
    try {
      if (onUpdateTicketStatus) {
        await onUpdateTicketStatus(ticketId, status, notes);
      } else {
        await api.updateTicket(ticketId, { status, solutionNotes: notes });
      }
      if (status === 'resuelto') {
        setResolvingTicketId(null);
        setTicketSolutionText('');
      }
    } catch {
      onNotify('No se pudo actualizar el ticket');
    } finally {
      setTicketActionBusyId(null);
    }
  };
  const [editName, setEditName] = useState<string>('');
  const [editCategory, setEditCategory] = useState<string>('');
  const [isNewCategoryMode, setIsNewCategoryMode] = useState<boolean>(false);
  const [batchCatInput, setBatchCatInput] = useState<string>('');
  const [batchCatSelect, setBatchCatSelect] = useState<string>('');
  const [isNewBatchCatMode, setIsNewBatchCatMode] = useState<boolean>(false);
  const [showBatchCat, setShowBatchCat] = useState<boolean>(false);
  const [confirmPower, setConfirmPower] = useState<'restart' | 'shutdown' | null>(null);
  const [quickMenuHost, setQuickMenuHost] = useState<string | null>(null);
  const quickMenuHostRef = React.useRef<string | null>(null);
  quickMenuHostRef.current = quickMenuHost;
  const [closingQuickHost, setClosingQuickHost] = useState<string | null>(null);
  const [quickConfirmAction, setQuickConfirmAction] = useState<'restart' | 'shutdown' | null>(null);
  const closeQuickTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressFiredRef = React.useRef<boolean>(false);
  const lastLongPressAtRef = React.useRef<number>(0);

  const loadPrefs = useCallback(async () => {
    try {
      const p = await api.getMonitorPrefs();
      setPrefs(p);
    } catch {}
  }, []);

  useEffect(() => {
    loadPrefs();
  }, [loadPrefs]);

  // Solo equipos computacionales con agente o PC/Laptop/Server según filtro
  const monitorDevices = useMemo(() => {
    return devices
      .filter(d => {
        const t = (d.deviceType || '').toLowerCase();
        const isComp = t === 'pc' || t === 'laptop' || t === 'server' || Boolean(d.stivieInstalled);
        if (!isComp) return false;
        if (remoteFilterMode === 'stivie_only') return Boolean(d.stivieInstalled);
        return true;
      })
      .sort((a, b) => (a.hostname || '').localeCompare(b.hostname || '', 'es', { numeric: true, sensitivity: 'base' }));
  }, [devices, remoteFilterMode]);

  const getDeviceCategory = useCallback((d: Device) => {
    const key = d.hostname.toUpperCase();
    const custom = prefs[key]?.categoryGroup?.trim();
    if (custom) return custom;
    if (d.department?.trim()) return d.department.trim();
    if (d.location?.trim()) return d.location.trim();
    return 'General';
  }, [prefs]);

  const getDeviceDisplayName = useCallback((d: Device) => {
    const key = d.hostname.toUpperCase();
    const custom = prefs[key]?.customName?.trim();
    return custom || d.hostname;
  }, [prefs]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    monitorDevices.forEach(d => set.add(getDeviceCategory(d)));
    return Array.from(set).sort();
  }, [monitorDevices, getDeviceCategory]);

  const visibleDevices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return monitorDevices.filter(d => {
      if (activeCategory !== 'ALL' && getDeviceCategory(d) !== activeCategory) return false;
      if (!q) return true;
      const customName = (prefs[d.hostname.toUpperCase()]?.customName || '').toLowerCase();
      return (
        (d.hostname || '').toLowerCase().includes(q) ||
        customName.includes(q) ||
        (d.assignedUser || '').toLowerCase().includes(q) ||
        (d.ipAddress || '').toLowerCase().includes(q) ||
        getDeviceCategory(d).toLowerCase().includes(q)
      );
    });
  }, [monitorDevices, activeCategory, getDeviceCategory, searchQuery, prefs]);

  const editingDevice = useMemo(() => {
    if (!editingHost) return null;
    return devices.find(d => d.hostname.toUpperCase() === editingHost.toUpperCase()) || null;
  }, [devices, editingHost]);

  // Monitoreo bajo demanda (auto-pausa tras 10 min para cuidar tu cuota de Cloudflare)
  useEffect(() => {
    if (!liveMonitor || visibleDevices.length === 0) return;
    let active = true;
    const startAt = Date.now();

    const visibleOnlineHosts = visibleDevices
      .filter(d => isDeviceOnline(d))
      .map(d => d.hostname.toUpperCase());

    const sendWatch = async () => {
      if (!active) return;
      if (Date.now() - startAt > 10 * 60 * 1000) {
        setLiveMonitor(false);
        onNotify('Monitoreo pausado automáticamente tras 10 min para ahorrar cuota.');
        return;
      }
      if (visibleOnlineHosts.length > 0) {
        api.watchMonitorRoom(visibleOnlineHosts).catch(() => {});
      }
    };

    const fetchThumbs = async () => {
      if (!active) return;
      try {
        const nextThumbs = await api.getMonitorThumbnails();
        if (active) setThumbs(nextThumbs);
      } catch {}
    };

    sendWatch();
    fetchThumbs();
    const watchTimer = setInterval(sendWatch, 18000);
    const thumbTimer = setInterval(fetchThumbs, 2000);

    return () => {
      active = false;
      clearInterval(watchTimer);
      clearInterval(thumbTimer);
    };
  }, [liveMonitor, visibleDevices, isDeviceOnline, onNotify]);

  const selectSingle = (hostname: string) => {
    const key = hostname.toUpperCase();
    setSelectedHosts(prev => {
      if (prev.size === 1 && prev.has(key)) return new Set();
      return new Set([key]);
    });
  };

  const toggleSelect = (hostname: string) => {
    const key = hostname.toUpperCase();
    setSelectedHosts(prev => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const toggleSelectAllVisible = () => {
    const allVisibleKeys = visibleDevices.map(d => d.hostname.toUpperCase());
    const allSelected = allVisibleKeys.length > 0 && allVisibleKeys.every(k => selectedHosts.has(k));
    if (allSelected) {
      setSelectedHosts(new Set());
    } else {
      setSelectedHosts(new Set(allVisibleKeys));
    }
  };

  const selectedOnlineHosts = useMemo(() => {
    return devices
      .filter(d => selectedHosts.has(d.hostname.toUpperCase()) && Boolean(d.stivieInstalled) && isDeviceOnline(d))
      .map(d => d.hostname.toUpperCase());
  }, [devices, selectedHosts, isDeviceOnline]);

  const handleBatchCommand = async (action: 'display_clone' | 'restart' | 'shutdown' | 'update_stivie') => {
    const targets = action === 'update_stivie' ? selectedOnlineHosts : Array.from(selectedHosts);
    if (targets.length === 0) {
      if (action === 'update_stivie') {
        onNotify('Ninguna de las PC seleccionadas está encendida para actualizar STIVIE.');
      }
      return;
    }
    setBusyAction(action);
    setConfirmPower(null);
    try {
      await api.triggerRemoteActionBatch(targets, action);
      const label = action === 'display_clone'
        ? 'Duplicar pantalla'
        : action === 'restart'
          ? 'Reinicio'
          : action === 'update_stivie'
            ? 'Actualizar STIVIE'
            : 'Apagado';
      onNotify(`Comando "${label}" enviado a ${targets.length} equipo(s)${action === 'update_stivie' ? ' encendido(s)' : ' simultáneamente'}.`);
    } catch (err: any) {
      onNotify(err?.message || 'Error enviando comando masivo');
    } finally {
      setBusyAction(null);
    }
  };

  const closeQuickMenu = useCallback(() => {
    const current = quickMenuHostRef.current;
    if (!current) return;
    if (closeQuickTimerRef.current) clearTimeout(closeQuickTimerRef.current);
    setQuickMenuHost(null);
    setClosingQuickHost(current);
    closeQuickTimerRef.current = setTimeout(() => {
      setClosingQuickHost(null);
      setQuickConfirmAction(null);
    }, 220);
  }, []);

  const toggleQuickMenu = useCallback((key: string) => {
    if (closeQuickTimerRef.current) {
      clearTimeout(closeQuickTimerRef.current);
      closeQuickTimerRef.current = null;
    }
    if (quickMenuHostRef.current === key) {
      setQuickMenuHost(null);
      setClosingQuickHost(key);
      closeQuickTimerRef.current = setTimeout(() => {
        setClosingQuickHost(null);
        setQuickConfirmAction(null);
      }, 220);
      return;
    }
    setClosingQuickHost(null);
    setQuickConfirmAction(null);
    setQuickMenuHost(key);
  }, []);

  const handleSingleCommand = async (hostname: string, action: 'display_clone' | 'restart' | 'shutdown') => {
    setBusyAction(action);
    closeQuickMenu();
    try {
      await api.triggerRemoteActionBatch([hostname], action);
      const label = action === 'display_clone' ? 'Duplicar pantalla' : action === 'restart' ? 'Reinicio' : 'Apagado';
      onNotify(`Comando "${label}" enviado a ${hostname}.`);
    } catch (err: any) {
      onNotify(err?.message || 'Error enviando comando');
    } finally {
      setBusyAction(null);
    }
  };

  const startLongPress = (key: string) => {
    if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
    longPressFiredRef.current = false;
    longPressTimerRef.current = setTimeout(() => {
      longPressFiredRef.current = true;
      lastLongPressAtRef.current = Date.now();
      toggleQuickMenu(key);
      try { navigator.vibrate?.(12); } catch {}
    }, 420);
  };

  const handleContextMenu = (e: React.MouseEvent, key: string) => {
    e.preventDefault();
    // Si el timer de long-press ya abrió/cerró el menú recién, ignorar contextmenu sintético
    if (longPressFiredRef.current || Date.now() - lastLongPressAtRef.current < 900) {
      return;
    }
    // Si contextmenu llegó antes que el timer (ej. ~390ms en Android), cancelar el timer pendiente
    cancelLongPress();
    longPressFiredRef.current = true;
    lastLongPressAtRef.current = Date.now();
    toggleQuickMenu(key);
  };

  const cancelLongPress = () => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  const handleSaveSinglePref = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingHost) return;
    try {
      await api.saveMonitorPref(editingHost, editName, editCategory);
      setPrefs(prev => ({
        ...prev,
        [editingHost]: { customName: editName.trim(), categoryGroup: editCategory.trim() }
      }));
      onNotify(`Nombre y categoría actualizados para ${editingHost}`);
      setEditingHost(null);
      setClosingEditModal(false);
    } catch {
      onNotify('No se pudo guardar el nombre personalizado');
    }
  };

  const handleBatchCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    const targets = Array.from(selectedHosts);
    const finalCat = (isNewBatchCatMode ? batchCatInput : batchCatSelect).trim();
    if (targets.length === 0 || !finalCat) return;
    try {
      await api.saveMonitorCategoryBatch(targets, finalCat);
      setPrefs(prev => {
        const next = { ...prev };
        targets.forEach(h => {
          next[h] = { customName: next[h]?.customName || '', categoryGroup: finalCat };
        });
        return next;
      });
      onNotify(`${targets.length} equipos movidos a "${finalCat}"`);
      setBatchCatInput('');
      setBatchCatSelect('');
      setIsNewBatchCatMode(false);
      setShowBatchCat(false);
    } catch {
      onNotify('No se pudo asignar la categoría');
    }
  };

  const selectedCount = selectedHosts.size;
  const lastBatchCountRef = React.useRef<number>(2);
  if (selectedCount >= 2) lastBatchCountRef.current = selectedCount;
  const displayBatchCount = selectedCount >= 2 ? selectedCount : lastBatchCountRef.current;
  const openTicketCountByHost = useMemo(() => {
    const map = new Map<string, number>();
    tickets.forEach(t => {
      if (t.status !== 'resuelto' && t.hostname) {
        const k = t.hostname.toUpperCase();
        map.set(k, (map.get(k) || 0) + 1);
      }
    });
    return map;
  }, [tickets]);

  const renderQuickOverlay = (d: Device, key: string, catName: string) => {
    const isOpen = quickMenuHost === key;
    const isClosing = closingQuickHost === key && !isOpen;
    if (!isOpen && !isClosing) return null;
    return (
      <div
        className="veyon-quick-overlay"
        style={{
          position: 'absolute',
          inset: 0,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '8px',
          padding: '6px',
          pointerEvents: isClosing ? 'none' : 'auto',
          animation: isClosing
            ? 'veyonQuickFadeOut 0.22s cubic-bezier(0.16, 1, 0.3, 1) forwards'
            : 'veyonQuickFade 0.2s cubic-bezier(0.16, 1, 0.3, 1) forwards',
          zIndex: 10
        }}
      >
        {quickConfirmAction ? (
          <>
            <button
              type="button"
              className="veyon-quick-btn"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => { e.stopPropagation(); handleSingleCommand(key, quickConfirmAction); }}
              style={{
                width: '34px',
                height: '34px',
                padding: 0,
                borderRadius: '9px',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                backgroundColor: quickConfirmAction === 'restart' ? 'rgba(245, 158, 11, 0.24)' : 'rgba(239, 68, 68, 0.26)',
                border: quickConfirmAction === 'restart' ? '1.5px solid rgba(251, 191, 36, 0.7)' : '1.5px solid rgba(248, 113, 113, 0.7)',
                color: quickConfirmAction === 'restart' ? '#fbbf24' : '#f87171',
                animation: 'veyonQuickBtnIn 0.2s cubic-bezier(0.16, 1, 0.3, 1) backwards'
              }}
              title={`Confirmar ${quickConfirmAction === 'restart' ? 'Reinicio' : 'Apagado'}`}
            >
              <Check size={16} color={quickConfirmAction === 'restart' ? '#fbbf24' : '#f87171'} fill="none" strokeWidth={2.4} />
            </button>
            <button
              type="button"
              className="veyon-quick-btn"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => { e.stopPropagation(); setQuickConfirmAction(null); }}
              style={{
                width: '34px',
                height: '34px',
                padding: 0,
                borderRadius: '9px',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                backgroundColor: 'rgba(148, 163, 184, 0.2)',
                border: '1.5px solid rgba(203, 213, 225, 0.5)',
                color: '#e2e8f0',
                animation: 'veyonQuickBtnIn 0.2s cubic-bezier(0.16, 1, 0.3, 1) 40ms backwards'
              }}
              title="Cancelar"
            >
              <X size={16} color="#e2e8f0" fill="none" strokeWidth={2.4} />
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              className="veyon-quick-btn"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                closeQuickMenu();
                setEditingHost(key);
                setEditName(prefs[key]?.customName || '');
                setEditCategory(prefs[key]?.categoryGroup || catName);
                setIsNewCategoryMode(false);
              }}
              style={{
                position: 'absolute',
                top: '6px',
                right: '6px',
                width: '22px',
                height: '22px',
                padding: 0,
                borderRadius: '6px',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                backgroundColor: 'rgba(15, 23, 42, 0.55)',
                border: '1px solid rgba(255, 255, 255, 0.35)',
                color: '#ffffff',
                animation: 'veyonQuickBtnIn 0.2s cubic-bezier(0.16, 1, 0.3, 1) backwards'
              }}
              title="Personalizar y Gestión STIVIE"
            >
              <Edit3 size={12} color="#ffffff" fill="none" strokeWidth={2.2} />
            </button>
            <button
              type="button"
              className="veyon-quick-btn"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => { e.stopPropagation(); closeQuickMenu(); onConnectRemote(d); }}
              style={{
                width: '32px',
                height: '32px',
                padding: 0,
                borderRadius: '8px',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                backgroundColor: 'rgba(16, 185, 129, 0.92)',
                border: '1.5px solid #059669',
                color: '#ffffff',
                boxShadow: '0 2px 8px rgba(16, 185, 129, 0.35)',
                animation: 'veyonQuickBtnIn 0.22s cubic-bezier(0.16, 1, 0.3, 1) 0ms backwards'
              }}
              title="Conectar Remoto"
            >
              <Monitor size={16} color="#ffffff" fill="none" strokeWidth={2.3} />
            </button>
            <button
              type="button"
              className="veyon-quick-btn"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => { e.stopPropagation(); handleSingleCommand(key, 'display_clone'); }}
              style={{
                width: '32px',
                height: '32px',
                padding: 0,
                borderRadius: '8px',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                backgroundColor: 'rgba(14, 165, 233, 0.92)',
                border: '1.5px solid #0284c7',
                color: '#ffffff',
                boxShadow: '0 2px 8px rgba(14, 165, 233, 0.35)',
                animation: 'veyonQuickBtnIn 0.22s cubic-bezier(0.16, 1, 0.3, 1) 35ms backwards'
              }}
              title="Duplicar Pantalla"
            >
              <ScreenShare size={16} color="#ffffff" fill="none" strokeWidth={2.3} />
            </button>
            <button
              type="button"
              className="veyon-quick-btn"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => { e.stopPropagation(); setQuickConfirmAction('restart'); }}
              style={{
                width: '32px',
                height: '32px',
                padding: 0,
                borderRadius: '8px',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                backgroundColor: 'rgba(245, 158, 11, 0.94)',
                border: '1.5px solid #d97706',
                color: '#ffffff',
                boxShadow: '0 2px 8px rgba(245, 158, 11, 0.35)',
                animation: 'veyonQuickBtnIn 0.22s cubic-bezier(0.16, 1, 0.3, 1) 70ms backwards'
              }}
              title="Reiniciar Equipo"
            >
              <RotateCw size={16} color="#ffffff" fill="none" strokeWidth={2.3} />
            </button>
            <button
              type="button"
              className="veyon-quick-btn"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => { e.stopPropagation(); setQuickConfirmAction('shutdown'); }}
              style={{
                width: '32px',
                height: '32px',
                padding: 0,
                borderRadius: '8px',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                backgroundColor: 'rgba(239, 68, 68, 0.92)',
                border: '1.5px solid #dc2626',
                color: '#ffffff',
                boxShadow: '0 2px 8px rgba(239, 68, 68, 0.35)',
                animation: 'veyonQuickBtnIn 0.22s cubic-bezier(0.16, 1, 0.3, 1) 105ms backwards'
              }}
              title="Apagar Equipo"
            >
              <Power size={16} color="#ffffff" fill="none" strokeWidth={2.3} />
            </button>
          </>
        )}
      </div>
    );
  };

  return (
    <div style={{
      display: 'flex',
      flexDirection: 'column',
      gap: '14px',
      opacity: mounted ? 1 : 0,
      transform: mounted ? 'translateY(0)' : 'translateY(6px)',
      transition: 'opacity 0.26s cubic-bezier(0.16, 1, 0.3, 1), transform 0.26s cubic-bezier(0.16, 1, 0.3, 1)'
    }}>
      <style>{`
        @keyframes veyonBarIn {
          from { opacity: 0; transform: translateY(-6px) scale(0.985); }
          to { opacity: 1; transform: translateY(0) scale(1); }
        }
        @keyframes veyonQuickFade {
          from { opacity: 0; }
          to { opacity: 1; }
        }
        @keyframes veyonQuickFadeOut {
          from { opacity: 1; transform: translateY(0); }
          to { opacity: 0; transform: translateY(6px); }
        }
        @keyframes veyonQuickBtnIn {
          from { opacity: 0; transform: translateY(8px); }
          to { opacity: 1; transform: translateY(0); }
        }
        .veyon-quick-overlay {
          background-color: rgba(15, 23, 42, 0.46);
          -webkit-backdrop-filter: blur(10px) saturate(150%);
          backdrop-filter: blur(10px) saturate(150%);
        }
        [data-mode="light"] .veyon-quick-overlay {
          background-color: rgba(255, 255, 255, 0.62);
          -webkit-backdrop-filter: blur(10px) saturate(165%);
          backdrop-filter: blur(10px) saturate(165%);
        }
        .veyon-quick-btn {
          transition: transform 0.18s cubic-bezier(0.16, 1, 0.3, 1), background-color 0.18s ease, border-color 0.18s ease, box-shadow 0.18s ease !important;
        }
        .veyon-quick-btn:hover {
          transform: translateY(-3px) !important;
          box-shadow: 0 6px 16px rgba(0, 0, 0, 0.26) !important;
        }
        .veyon-quick-btn:active {
          transform: translateY(1px) !important;
          box-shadow: inset 0 2px 6px rgba(0, 0, 0, 0.22) !important;
        }
        .veyon-screen-frame {
          background-color: #273449;
          border: 3px solid #475569;
          box-shadow: 0 6px 16px rgba(0, 0, 0, 0.28);
        }
        .veyon-screen-frame.is-online {
          background-color: #1e293b;
          border-color: #64748b;
        }
        .veyon-screen-frame.has-thumb {
          background-color: #0f172a;
        }
        [data-mode="light"] .veyon-screen-frame {
          background-color: #e2e8f0;
          border: 3px solid #94a3b8;
          box-shadow: 0 4px 14px rgba(15, 23, 42, 0.12);
        }
        [data-mode="light"] .veyon-screen-frame.is-online {
          background-color: #f8fafc;
          border-color: #64748b;
        }
        [data-mode="light"] .veyon-screen-frame.has-thumb {
          background-color: #0f172a;
        }
        .veyon-batch-btn {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          cursor: pointer;
          transition: transform 0.18s cubic-bezier(0.16, 1, 0.3, 1), filter 0.18s ease, box-shadow 0.18s ease, background-color 0.18s ease;
        }
        .veyon-batch-btn:hover:not(:disabled) {
          transform: translateY(-1px);
          filter: brightness(1.08);
          box-shadow: 0 4px 12px rgba(0, 0, 0, 0.12);
        }
        .veyon-batch-btn:active:not(:disabled) {
          transform: scale(0.97);
        }
      `}</style>
      {/* Barra Superior: Categorías + Monitoreo en Vivo + Selección */}
      <div
        className="acrylic-panel"
        style={{
          padding: '12px 16px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '10px',
          borderRadius: '14px'
        }}
      >
        {/* Pestañas por Categoría / Lista */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
          <Layers size={15} color="var(--accent-primary)" />
          <button
            type="button"
            onClick={() => setActiveCategory('ALL')}
            className={`nav-tab-btn ${activeCategory === 'ALL' ? 'nav-tab-active' : ''}`}
            style={{ fontSize: '0.73rem', padding: '5px 10px', borderRadius: '8px' }}
          >
            Todos ({monitorDevices.length})
          </button>
          {categories.map(cat => (
            <button
              type="button"
              key={cat}
              onClick={() => setActiveCategory(cat)}
              className={`nav-tab-btn ${activeCategory === cat ? 'nav-tab-active' : ''}`}
              style={{ fontSize: '0.73rem', padding: '5px 10px', borderRadius: '8px' }}
            >
              {cat} ({monitorDevices.filter(d => getDeviceCategory(d) === cat).length})
            </button>
          ))}
        </div>

        {/* Controles de Supervisión */}
        <div className="veyon-supervision-controls" style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '8px', flexWrap: 'wrap', flex: '1 1 auto', marginLeft: 'auto' }}>
          {onChangeFilterMode && (
            <div style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '3px',
              background: 'var(--bg-canvas-subtle)',
              padding: '3px',
              borderRadius: '8px',
              border: '1px solid var(--border-acrylic)'
            }}>
              <button
                type="button"
                onClick={() => onChangeFilterMode('stivie_only')}
                className={`nav-tab-btn ${remoteFilterMode === 'stivie_only' ? 'nav-tab-active' : ''}`}
                style={{ fontSize: '0.71rem', padding: '4px 8px', borderRadius: '6px' }}
              >
                STIVIE ({stivieCount ?? monitorDevices.length})
              </button>
              <button
                type="button"
                onClick={() => onChangeFilterMode('all')}
                className={`nav-tab-btn ${remoteFilterMode === 'all' ? 'nav-tab-active' : ''}`}
                style={{ fontSize: '0.71rem', padding: '4px 8px', borderRadius: '6px' }}
              >
                Todos ({allCount ?? devices.length})
              </button>
            </div>
          )}

          <div style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '3px',
            background: 'var(--bg-canvas-subtle)',
            padding: '3px',
            borderRadius: '9px',
            border: '1px solid var(--border-acrylic)',
            marginLeft: 'auto'
          }}>
            <button
              type="button"
              onClick={() => {
                setMultiSelectMode(prev => {
                  const next = !prev;
                  if (!next) setSelectedHosts(new Set());
                  return next;
                });
              }}
              className={`nav-tab-btn ${multiSelectMode ? 'nav-tab-active' : ''}`}
              style={{
                fontSize: '0.72rem',
                padding: '4px 9px',
                borderRadius: '6px',
                transition: 'all 0.18s cubic-bezier(0.16, 1, 0.3, 1)'
              }}
              title={multiSelectMode ? 'Salir de selección múltiple' : 'Activar selección múltiple'}
            >
              <CheckSquare size={13} />
              <span>{multiSelectMode ? 'Listo' : 'Múltiple'}</span>
            </button>

            {multiSelectMode && (
              <button
                type="button"
                onClick={toggleSelectAllVisible}
                className="nav-tab-btn"
                style={{
                  fontSize: '0.72rem',
                  padding: '4px 8px',
                  borderRadius: '6px',
                  animation: 'veyonQuickFade 0.18s ease forwards'
                }}
                title="Marcar o desmarcar todos los visibles"
              >
                <span>{visibleDevices.length > 0 && visibleDevices.every(d => selectedHosts.has(d.hostname.toUpperCase())) ? 'Ninguno' : 'Todos'}</span>
              </button>
            )}

            <span style={{ width: '1px', height: '16px', backgroundColor: 'var(--border-acrylic)', margin: '0 2px' }} />

            <button
              type="button"
              onClick={() => setLiveMonitor(prev => !prev)}
              className="nav-tab-btn"
              style={{
                fontSize: '0.72rem',
                fontWeight: liveMonitor ? 800 : 600,
                padding: '4px 9px',
                borderRadius: '6px',
                backgroundColor: liveMonitor ? 'rgba(16, 185, 129, 0.16)' : 'transparent',
                color: liveMonitor ? '#10b981' : 'var(--text-secondary)',
                transition: 'all 0.18s cubic-bezier(0.16, 1, 0.3, 1)'
              }}
              title={liveMonitor ? 'Pausar miniaturas en vivo' : 'Activar miniaturas en vivo'}
            >
              {liveMonitor ? <Eye size={13} /> : <EyeOff size={13} />}
              <span>En vivo</span>
            </button>
          </div>
        </div>
      </div>

      {/* Barra de Acciones Masivas (solo visible cuando hay selección múltiple: 2 o más equipos, con transición suave de entrada y salida) */}
      <div
        aria-hidden={selectedCount < 2}
        style={{
          display: 'grid',
          gridTemplateRows: selectedCount >= 2 ? '1fr' : '0fr',
          opacity: selectedCount >= 2 ? 1 : 0,
          transform: selectedCount >= 2 ? 'translateY(0)' : 'translateY(-6px)',
          marginBottom: selectedCount >= 2 ? '0px' : '-14px',
          pointerEvents: selectedCount >= 2 ? 'auto' : 'none',
          transition: 'grid-template-rows 0.28s cubic-bezier(0.16, 1, 0.3, 1), opacity 0.22s ease, transform 0.28s cubic-bezier(0.16, 1, 0.3, 1), margin-bottom 0.28s cubic-bezier(0.16, 1, 0.3, 1)'
        }}
      >
        <div style={{ overflow: 'hidden', minHeight: 0 }}>
          <div
            className="acrylic-panel"
            style={{
              padding: '10px 14px',
              borderRadius: '12px',
              border: '1.5px solid var(--accent-primary)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '10px'
            }}
          >
            <span style={{ fontSize: '0.8rem', fontWeight: 800, color: 'var(--text-primary)' }}>
              {displayBatchCount} equipos seleccionados
            </span>

            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => handleBatchCommand('display_clone')}
                className="veyon-batch-btn"
                style={{
                  padding: '6px 12px',
                  fontSize: '0.74rem',
                  fontWeight: 700,
                  borderRadius: '8px',
                  backgroundColor: 'rgba(14, 165, 233, 0.14)',
                  border: '1px solid rgba(14, 165, 233, 0.45)',
                  color: '#0284c7'
                }}
              >
                <ScreenShare size={14} color="#0ea5e9" fill="none" strokeWidth={2.2} />
                <span style={{ color: '#0ea5e9' }}>Duplicar Pantalla</span>
              </button>

              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => setConfirmPower('restart')}
                className="veyon-batch-btn"
                style={{
                  padding: '6px 12px',
                  fontSize: '0.74rem',
                  fontWeight: 700,
                  borderRadius: '8px',
                  backgroundColor: 'rgba(245, 158, 11, 0.14)',
                  border: '1px solid rgba(245, 158, 11, 0.45)',
                  color: '#d97706'
                }}
              >
                <RotateCw size={14} color="#f59e0b" fill="none" strokeWidth={2.2} />
                <span style={{ color: '#f59e0b' }}>Reiniciar</span>
              </button>

              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => setConfirmPower('shutdown')}
                className="veyon-batch-btn"
                style={{
                  padding: '6px 12px',
                  fontSize: '0.74rem',
                  fontWeight: 700,
                  borderRadius: '8px',
                  backgroundColor: 'rgba(239, 68, 68, 0.14)',
                  border: '1px solid rgba(239, 68, 68, 0.45)',
                  color: '#ef4444'
                }}
              >
                <Power size={14} color="#ef4444" fill="none" strokeWidth={2.2} />
                <span style={{ color: '#ef4444' }}>Apagar</span>
              </button>

              <button
                type="button"
                disabled={busyAction !== null || selectedOnlineHosts.length === 0}
                onClick={() => handleBatchCommand('update_stivie')}
                className="veyon-batch-btn"
                style={{
                  padding: '6px 12px',
                  fontSize: '0.74rem',
                  fontWeight: 700,
                  borderRadius: '8px',
                  backgroundColor: selectedOnlineHosts.length > 0 ? 'rgba(253, 186, 48, 0.16)' : 'rgba(148, 163, 184, 0.10)',
                  border: selectedOnlineHosts.length > 0 ? '1px solid rgba(253, 186, 48, 0.5)' : '1px solid var(--border-acrylic)',
                  color: selectedOnlineHosts.length > 0 ? '#d97706' : 'var(--text-muted)',
                  opacity: selectedOnlineHosts.length > 0 ? 1 : 0.6,
                  cursor: selectedOnlineHosts.length > 0 ? 'pointer' : 'not-allowed'
                }}
                title={
                  selectedOnlineHosts.length > 0
                    ? `Actualizar STIVIE en ${selectedOnlineHosts.length} equipo(s) encendido(s)`
                    : 'Ninguno de los equipos seleccionados está encendido'
                }
              >
                <RefreshCw size={14} className={busyAction === 'update_stivie' ? 'spin-fast' : ''} color={selectedOnlineHosts.length > 0 ? '#f59e0b' : 'currentColor'} fill="none" strokeWidth={2.2} />
                <span>Actualizar STIVIE ({selectedOnlineHosts.length})</span>
              </button>

              <button
                type="button"
                onClick={() => setShowBatchCat(prev => !prev)}
                className="veyon-batch-btn"
                style={{
                  padding: '6px 12px',
                  fontSize: '0.74rem',
                  fontWeight: 700,
                  borderRadius: '8px',
                  backgroundColor: 'rgba(139, 92, 246, 0.14)',
                  border: '1px solid rgba(139, 92, 246, 0.42)',
                  color: '#8b5cf6'
                }}
              >
                <FolderPlus size={14} color="#8b5cf6" fill="none" strokeWidth={2.2} />
                <span style={{ color: '#8b5cf6' }}>Categoría</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setSelectedHosts(new Set());
                  setMultiSelectMode(false);
                }}
                className="veyon-batch-btn"
                style={{
                  padding: '6px 9px',
                  fontSize: '0.74rem',
                  borderRadius: '8px',
                  backgroundColor: 'rgba(148, 163, 184, 0.14)',
                  border: '1px solid rgba(148, 163, 184, 0.35)',
                  color: 'var(--text-secondary)'
                }}
                title="Limpiar selección"
              >
                <X size={14} fill="none" strokeWidth={2.2} />
              </button>
            </div>

          {confirmPower && (
            <div style={{
              width: '100%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              paddingTop: '8px',
              borderTop: '1px solid var(--border-acrylic)',
              gap: '10px',
              flexWrap: 'wrap',
              animation: 'veyonBarIn 0.2s cubic-bezier(0.16, 1, 0.3, 1) forwards'
            }}>
              <span style={{ fontSize: '0.76rem', fontWeight: 700, color: '#ef4444' }}>
                ¿Confirmas {confirmPower === 'restart' ? 'REINICIAR' : 'APAGAR'} {displayBatchCount} equipo(s) al mismo tiempo?
              </span>
              <div style={{ display: 'flex', gap: '8px' }}>
                <button type="button" onClick={() => setConfirmPower(null)} className="btn-flat" style={{ fontSize: '0.72rem', padding: '5px 10px' }}>
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={() => handleBatchCommand(confirmPower)}
                  className="btn-flat btn-danger"
                  style={{ fontSize: '0.72rem', padding: '5px 12px', fontWeight: 800 }}
                >
                  Sí, ejecutar en todos
                </button>
              </div>
            </div>
          )}

          {showBatchCat && (
            <form
              onSubmit={handleBatchCategory}
              style={{
                width: '100%',
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                flexWrap: 'wrap',
                paddingTop: '8px',
                borderTop: '1px solid var(--border-acrylic)',
                animation: 'veyonBarIn 0.2s cubic-bezier(0.16, 1, 0.3, 1) forwards'
              }}
            >
              {!isNewBatchCatMode ? (
                <div style={{ flex: 1, minWidth: '200px' }}>
                  <CustomSelect
                    value={batchCatSelect}
                    onChange={(val) => {
                      if (val === '__NEW__') {
                        setIsNewBatchCatMode(true);
                        setBatchCatInput('');
                      } else {
                        setBatchCatSelect(val);
                      }
                    }}
                    placeholder="Seleccionar categoría existente o crear nueva..."
                    options={[
                      ...categories.map(c => ({ value: c, label: c })),
                      { value: '__NEW__', label: '+ Nueva categoría...', icon: <FolderPlus size={13} color="var(--accent-primary)" /> }
                    ]}
                  />
                </div>
              ) : (
                <div style={{ flex: 1, minWidth: '200px', display: 'flex', gap: '6px' }}>
                  <input
                    type="text"
                    autoFocus
                    value={batchCatInput}
                    onChange={e => setBatchCatInput(e.target.value)}
                    placeholder="Nombre de la nueva categoría..."
                    className="form-input"
                    style={{ flex: 1, padding: '6px 10px', borderRadius: '8px', fontSize: '0.78rem' }}
                  />
                  <button
                    type="button"
                    onClick={() => { setIsNewBatchCatMode(false); setBatchCatInput(''); }}
                    className="btn-flat"
                    style={{ fontSize: '0.72rem', padding: '5px 10px' }}
                  >
                    Lista
                  </button>
                </div>
              )}
              <button type="submit" className="btn-flat btn-primary" style={{ fontSize: '0.74rem', padding: '7px 14px', fontWeight: 800 }}>
                Asignar a {displayBatchCount}
              </button>
            </form>
          )}
          </div>
        </div>
      </div>

      {/* Grilla de Monitores estilo Veyon o estado vacío limpio */}
      {visibleDevices.length === 0 ? (
        <div
          className="acrylic-panel"
          style={{
            padding: '34px 20px',
            borderRadius: '16px',
            textAlign: 'center',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: '10px'
          }}
        >
          <Monitor size={30} color="var(--accent-cyan)" />
          <div style={{ fontSize: '0.96rem', fontWeight: 800, color: 'var(--text-primary)' }}>
            {searchQuery.trim()
              ? `No se encontraron equipos para "${searchQuery.trim()}"`
              : 'No hay estaciones con STIVIE en esta vista'}
          </div>
          <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', maxWidth: '460px' }}>
            {searchQuery.trim()
              ? 'Prueba con otro nombre, usuario o dirección IP.'
              : 'Instala STIVIE en cualquier PC cliente o muestra todo el inventario para vincular equipos existentes.'}
          </div>
          {!searchQuery.trim() && onChangeFilterMode && remoteFilterMode === 'stivie_only' && (
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '4px' }}>
              <button type="button" onClick={() => onChangeFilterMode('all')} className="btn-flat" style={{ fontSize: '0.76rem', padding: '7px 14px' }}>
                <Monitor size={14} />
                <span>Ver Todo el Inventario ({allCount ?? devices.length})</span>
              </button>
            </div>
          )}
        </div>
      ) : !liveMonitor ? (
        /* Vista tipo Lista por defecto cuando En Vivo está apagado */
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '8px',
            padding: '14px',
            borderRadius: '16px',
            backgroundColor: 'var(--bg-acrylic)',
            border: '1px solid var(--border-acrylic)',
            animation: 'veyonQuickFade 0.2s ease forwards'
          }}
        >
          {visibleDevices.map((d) => {
            const key = d.hostname.toUpperCase();
            const online = isDeviceOnline(d);
            const isSelected = selectedHosts.has(key);
            const isHovered = hoveredHost === key;
            const openCount = openTicketCountByHost.get(key) || 0;
            const displayName = getDeviceDisplayName(d);
            const catName = getDeviceCategory(d);

            return (
              <div
                key={d.id}
                onDoubleClick={() => onConnectRemote(d)}
                onContextMenu={(e) => handleContextMenu(e, key)}
                onPointerDown={() => startLongPress(key)}
                onPointerUp={cancelLongPress}
                onPointerLeave={() => { cancelLongPress(); setHoveredHost(null); }}
                onPointerCancel={cancelLongPress}
                onMouseEnter={() => setHoveredHost(key)}
                onMouseLeave={() => setHoveredHost(null)}
                onClick={() => {
                  if (longPressFiredRef.current || Date.now() - lastLongPressAtRef.current < 700) {
                    longPressFiredRef.current = false;
                    return;
                  }
                  if (quickMenuHost === key) {
                    closeQuickMenu();
                    return;
                  }
                  if (multiSelectMode) {
                    toggleSelect(d.hostname);
                  } else {
                    selectSingle(d.hostname);
                  }
                }}
                style={{
                  position: 'relative',
                  overflow: 'hidden',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: '10px 14px',
                  padding: '11px 14px',
                  borderRadius: '12px',
                  backgroundColor: isSelected
                    ? 'rgba(253, 186, 48, 0.14)'
                    : isHovered
                      ? 'var(--bg-canvas-subtle)'
                      : 'var(--bg-canvas-subtle)',
                  border: isSelected
                    ? '1.5px solid var(--accent-primary)'
                    : isHovered
                      ? '1.5px solid var(--border-acrylic-hover, var(--border-acrylic))'
                      : '1px solid var(--border-acrylic)',
                  cursor: 'pointer',
                  userSelect: 'none',
                  WebkitUserSelect: 'none',
                  WebkitTouchCallout: 'none',
                  transition: 'background-color 0.18s ease, border-color 0.18s ease, transform 0.18s cubic-bezier(0.16, 1, 0.3, 1)',
                  transform: isHovered ? 'translateX(2px)' : 'translateX(0)'
                }}
                title="Clic para seleccionar • Doble clic para conectar • Mantener presionado para acciones"
              >
                <div style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '10px',
                  minWidth: 0,
                  flex: '1 1 220px',
                  filter: quickMenuHost === key ? 'blur(3px)' : 'none',
                  opacity: quickMenuHost === key ? 0.35 : 1,
                  transition: 'filter 0.18s ease, opacity 0.18s ease'
                }}>
                  {multiSelectMode && (
                    <button
                      type="button"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleSelect(d.hostname);
                      }}
                      style={{
                        background: 'transparent',
                        border: 'none',
                        padding: '2px',
                        color: isSelected ? '#FDBA30' : 'var(--text-muted)',
                        display: 'inline-flex',
                        cursor: 'pointer'
                      }}
                      aria-label={`Seleccionar ${displayName}`}
                    >
                      {isSelected ? <CheckSquare size={16} /> : <Square size={16} />}
                    </button>
                  )}

                  <span
                    style={{
                      width: '9px',
                      height: '9px',
                      borderRadius: '50%',
                      flexShrink: 0,
                      backgroundColor: online ? '#10b981' : d.stivieInstalled ? '#94a3b8' : '#f59e0b',
                      boxShadow: online ? '0 0 8px rgba(16, 185, 129, 0.7)' : 'none'
                    }}
                  />

                  <div style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: '2px' }}>
                    <div style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  flexWrap: 'wrap',
                  filter: quickMenuHost === key ? 'blur(3px)' : 'none',
                  opacity: quickMenuHost === key ? 0.35 : 1,
                  transition: 'filter 0.18s ease, opacity 0.18s ease'
                }}>
                      <span style={{ fontSize: '0.84rem', fontWeight: 800, color: 'var(--text-primary)' }}>
                        {displayName}
                      </span>
                      {displayName !== d.hostname && (
                        <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontFamily: 'monospace' }}>
                          {d.hostname}
                        </span>
                      )}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', fontSize: '0.72rem', color: 'var(--text-secondary)' }}>
                      <span>{d.assignedUser || 'Sin usuario'}</span>
                      <span>·</span>
                      <span style={{ fontFamily: 'monospace', color: 'var(--accent-cyan)' }}>{d.ipAddress || 'N/A'}</span>
                    </div>
                  </div>
                </div>

                <div style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  flexWrap: 'wrap',
                  filter: quickMenuHost === key ? 'blur(3px)' : 'none',
                  opacity: quickMenuHost === key ? 0.35 : 1,
                  transition: 'filter 0.18s ease, opacity 0.18s ease'
                }}>
                  <span style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '5px',
                    padding: '3px 9px',
                    borderRadius: '999px',
                    fontSize: '0.7rem',
                    fontWeight: 700,
                    backgroundColor: online
                      ? 'rgba(16, 185, 129, 0.14)'
                      : d.stivieInstalled
                        ? 'rgba(148, 163, 184, 0.14)'
                        : 'rgba(245, 158, 11, 0.14)',
                    border: online
                      ? '1px solid rgba(16, 185, 129, 0.38)'
                      : d.stivieInstalled
                        ? '1px solid rgba(148, 163, 184, 0.3)'
                        : '1px solid rgba(245, 158, 11, 0.38)',
                    color: online ? '#10b981' : d.stivieInstalled ? 'var(--text-secondary)' : '#f59e0b'
                  }}>
                    <Monitor size={12} fill="none" strokeWidth={2.2} />
                    <span>{online ? 'STIVIE activo' : d.stivieInstalled ? 'STIVIE inactivo' : 'Sin STIVIE'}</span>
                  </span>

                  {openCount > 0 && (
                    <button
                      type="button"
                      className="veyon-batch-btn"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        setTicketsModalHost(key);
                        setResolvingTicketId(null);
                        setTicketSolutionText('');
                      }}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '5px',
                        padding: '3px 10px',
                        borderRadius: '999px',
                        fontSize: '0.7rem',
                        fontWeight: 800,
                        backgroundColor: 'rgba(239, 68, 68, 0.14)',
                        border: '1px solid rgba(239, 68, 68, 0.45)',
                        color: '#ef4444',
                        cursor: 'pointer'
                      }}
                      title="Ver y atender tickets activos de este equipo"
                    >
                      <AlertTriangle size={12} fill="none" strokeWidth={2.2} />
                      <span style={{ color: '#ef4444' }}>{openCount} {openCount === 1 ? 'ticket activo' : 'tickets activos'}</span>
                    </button>
                  )}
                </div>

                {renderQuickOverlay(d, key, catName)}
              </div>
            );
          })}
        </div>
      ) : (
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(185px, 1fr))',
          gap: '16px',
          padding: '16px',
          borderRadius: '16px',
          backgroundColor: 'var(--bg-acrylic)',
          border: '1px solid var(--border-acrylic)',
          animation: 'veyonQuickFade 0.22s ease forwards'
        }}
      >
        {visibleDevices.map((d, idx) => {
          const key = d.hostname.toUpperCase();
          const online = isDeviceOnline(d);
          const isSelected = selectedHosts.has(key);
          const isHovered = hoveredHost === key;
          const hasAlert = (openTicketCountByHost.get(key) || 0) > 0;
          const thumb = thumbs[key]?.img;
          const displayName = getDeviceDisplayName(d);
          const catName = getDeviceCategory(d);

          return (
            <div
              key={d.id}
              onDoubleClick={() => onConnectRemote(d)}
              onContextMenu={(e) => handleContextMenu(e, key)}
              onPointerDown={() => startLongPress(key)}
              onPointerUp={cancelLongPress}
              onPointerLeave={() => { cancelLongPress(); setHoveredHost(null); }}
              onPointerCancel={cancelLongPress}
              onMouseEnter={() => setHoveredHost(key)}
              onMouseLeave={() => setHoveredHost(null)}
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: '6px',
                padding: '8px',
                borderRadius: '12px',
                backgroundColor: isSelected
                  ? 'rgba(253, 186, 48, 0.14)'
                  : isHovered
                    ? 'var(--bg-canvas-subtle)'
                    : 'transparent',
                border: isSelected
                  ? '1.5px solid var(--accent-primary)'
                  : isHovered
                    ? '1.5px solid var(--border-acrylic)'
                    : '1.5px solid transparent',
                boxShadow: isSelected
                  ? '0 8px 22px rgba(253, 186, 48, 0.18)'
                  : isHovered
                    ? '0 8px 20px rgba(0, 0, 0, 0.18)'
                    : 'none',
                transform: mounted
                  ? (isHovered && quickMenuHost !== key)
                    ? 'translateY(-2px)'
                    : 'none'
                  : 'translateY(8px)',
                opacity: mounted ? 1 : 0,
                cursor: 'pointer',
                userSelect: 'none',
                WebkitUserSelect: 'none',
                WebkitTouchCallout: 'none',
                transition: `transform 0.24s cubic-bezier(0.16, 1, 0.3, 1) ${Math.min(idx, 12) * 20}ms, opacity 0.24s ease ${Math.min(idx, 12) * 20}ms, background-color 0.2s ease, border-color 0.2s ease, box-shadow 0.2s ease`,
                position: 'relative'
              }}
              title="Clic para seleccionar • Doble clic para conectar en vivo"
            >
              {/* Marco de Monitor estilo Veyon */}
              <div
                className={`veyon-screen-frame ${online ? 'is-online' : ''} ${online && thumb ? 'has-thumb' : ''}`}
                onClick={() => {
                  if (longPressFiredRef.current || Date.now() - lastLongPressAtRef.current < 700) {
                    longPressFiredRef.current = false;
                    return;
                  }
                  if (quickMenuHost === key) {
                    closeQuickMenu();
                    return;
                  }
                  if (multiSelectMode) {
                    toggleSelect(d.hostname);
                  } else {
                    selectSingle(d.hostname);
                  }
                }}
                style={{
                  width: '100%',
                  aspectRatio: '16 / 10',
                  borderRadius: '6px',
                  overflow: 'hidden',
                  position: 'relative',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center'
                }}
              >
                {online && thumb ? (
                  <img
                    src={thumb}
                    alt={displayName}
                    style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                  />
                ) : hasAlert ? (
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px', color: '#ef4444' }}>
                    <AlertTriangle size={26} />
                  </div>
                ) : online ? (
                  <Monitor size={26} color="#10b981" />
                ) : null}

                {/* Checkbox de selección múltiple (solo visible cuando el modo selección múltiple está activo) */}
                {multiSelectMode && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleSelect(d.hostname);
                    }}
                    style={{
                      position: 'absolute',
                      top: '5px',
                      left: '5px',
                      background: 'rgba(9, 13, 24, 0.72)',
                      border: 'none',
                      borderRadius: '5px',
                      padding: '2px',
                      color: isSelected ? '#FDBA30' : '#cbd5e1',
                      display: 'flex',
                      cursor: 'pointer',
                      animation: 'veyonBarIn 0.18s cubic-bezier(0.16, 1, 0.3, 1) forwards'
                    }}
                    aria-label={`Seleccionar ${displayName}`}
                  >
                    {isSelected ? <CheckSquare size={15} /> : <Square size={15} />}
                  </button>
                )}

                {/* Indicador Online/Offline */}
                <span
                  style={{
                    position: 'absolute',
                    bottom: '5px',
                    right: '5px',
                    width: '8px',
                    height: '8px',
                    borderRadius: '50%',
                    backgroundColor: online ? '#10b981' : '#94a3b8',
                    boxShadow: online ? '0 0 6px #10b981' : 'none'
                  }}
                />

                {renderQuickOverlay(d, key, catName)}
              </div>

              {/* Base/Pie del monitor */}
              <div style={{ width: '36px', height: '4px', borderRadius: '2px', backgroundColor: '#64748b', marginTop: '-4px' }} />

              {/* Nombre personalizado + Hostname real */}
              <div style={{ textAlign: 'center', width: '100%', minWidth: 0 }}>
                <div style={{
                  fontSize: '0.76rem',
                  fontWeight: 800,
                  color: 'var(--text-primary)',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis'
                }}>
                  {displayName}
                </div>
                {displayName !== d.hostname && (
                  <div style={{ fontSize: '0.62rem', color: 'var(--text-muted)', fontFamily: 'monospace' }}>
                    {d.hostname}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
      )}

      {/* Modal rápido para editar nombre personalizado, categoría y gestión STIVIE */}
      {(editingHost || closingEditModal) && createPortal(
        <div
          className={`modal-backdrop-acrylic ${closingEditModal ? 'closing' : ''}`}
          style={{ zIndex: 10050, padding: '16px' }}
        >
          <form
            onSubmit={handleSaveSinglePref}
            onClick={e => e.stopPropagation()}
            className={`modal-window-acrylic ${closingEditModal ? 'closing' : ''}`}
            style={{
              width: '100%',
              maxWidth: '470px',
              borderRadius: '18px',
              overflow: 'hidden',
              display: 'flex',
              flexDirection: 'column'
            }}
          >
            <div
              className="modal-header-acrylic"
              style={{
                padding: '14px 20px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '12px'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
                <div style={{
                  width: '32px',
                  height: '32px',
                  borderRadius: '8px',
                  background: 'rgba(253, 186, 48, 0.14)',
                  color: 'var(--accent-primary)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0
                }}>
                  <Edit3 size={16} />
                </div>
                <span style={{ fontWeight: 800, fontSize: '0.96rem', color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  Personalizar {editingHost}
                </span>
              </div>
              <button type="button" onClick={closeEditModal} className="modal-close-btn" aria-label="Cerrar">
                <X size={16} />
              </button>
            </div>

            <div
              className="modal-body-scrollable"
              style={{
                padding: '18px 20px',
                display: 'flex',
                flexDirection: 'column',
                gap: '14px'
              }}
            >
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                <label style={{ fontSize: '0.74rem', fontWeight: 700, color: 'var(--text-secondary)' }}>
                  Nombre personalizado
                </label>
                <input
                  type="text"
                  autoFocus
                  value={editName}
                  onChange={e => setEditName(e.target.value)}
                  placeholder={`Ej: Micro 05 - 01 (dejar vacío para ${editingHost})`}
                  className="form-input"
                  style={{
                    width: '100%',
                    boxSizing: 'border-box',
                    padding: '9px 12px',
                    borderRadius: '10px',
                    fontSize: '0.84rem'
                  }}
                />
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                <label style={{ fontSize: '0.74rem', fontWeight: 700, color: 'var(--text-secondary)' }}>
                  Categoría / Lista
                </label>
                {!isNewCategoryMode ? (
                  <CustomSelect
                    value={editCategory}
                    onChange={(val) => {
                      if (val === '__NEW__') {
                        setIsNewCategoryMode(true);
                        setEditCategory('');
                      } else {
                        setEditCategory(val);
                      }
                    }}
                    placeholder="Seleccionar categoría..."
                    options={[
                      ...Array.from(new Set([...categories, ...(editCategory && !categories.includes(editCategory) ? [editCategory] : [])])).sort().map(c => ({
                        value: c,
                        label: c
                      })),
                      {
                        value: '__NEW__',
                        label: '+ Nueva categoría...',
                        icon: <FolderPlus size={14} color="var(--accent-primary)" />
                      }
                    ]}
                  />
                ) : (
                  <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                    <input
                      type="text"
                      autoFocus
                      value={editCategory}
                      onChange={e => setEditCategory(e.target.value)}
                      placeholder="Ej: Laboratorio 05, Aulas..."
                      className="form-input"
                      style={{
                        flex: 1,
                        boxSizing: 'border-box',
                        padding: '9px 12px',
                        borderRadius: '10px',
                        fontSize: '0.84rem'
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setIsNewCategoryMode(false);
                        setEditCategory(categories[0] || 'General');
                      }}
                      className="btn-flat"
                      style={{ fontSize: '0.74rem', padding: '8px 12px', whiteSpace: 'nowrap' }}
                    >
                      Ver Lista
                    </button>
                  </div>
                )}
              </div>

              {editingDevice && (
                <div style={{
                  padding: '12px 14px',
                  borderRadius: '12px',
                  backgroundColor: 'var(--bg-canvas-subtle)',
                  border: '1px solid var(--border-acrylic)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '10px'
                }}>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '6px 12px', fontSize: '0.73rem', color: 'var(--text-secondary)' }}>
                    <span>IP: <strong style={{ color: 'var(--accent-cyan)', fontFamily: 'monospace' }}>{editingDevice.ipAddress || 'N/A'}</strong></span>
                    <span>Usuario: <strong style={{ color: 'var(--text-primary)' }}>{editingDevice.assignedUser || 'Sin asignar'}</strong></span>
                    <span>SO: <strong style={{ color: 'var(--text-primary)' }}>{editingDevice.os || 'N/A'}</strong></span>
                    <span>RAM: <strong style={{ color: 'var(--text-primary)' }}>{editingDevice.ram || 'N/A'}</strong></span>
                  </div>

                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '7px' }}>
                    {onCheckConnection && (
                      <button
                        type="button"
                        disabled={checkingConnection}
                        onClick={() => onCheckConnection(editingDevice)}
                        className="btn-flat"
                        style={{ fontSize: '0.72rem', padding: '5px 10px', borderRadius: '8px' }}
                      >
                        <Activity size={13} className={checkingConnection ? 'spin-fast' : ''} />
                        <span>{checkingConnection ? 'Verificando...' : 'Verificar Señal'}</span>
                      </button>
                    )}

                    {onRemoteAction && editingDevice.stivieInstalled && (
                      <button
                        type="button"
                        disabled={remoteLoading !== null}
                        onClick={() => onRemoteAction(editingDevice, 'update_stivie')}
                        className="btn-flat"
                        style={{ fontSize: '0.72rem', padding: '5px 10px', borderRadius: '8px', color: 'var(--accent-primary)', borderColor: 'rgba(253, 186, 48, 0.45)' }}
                      >
                        <RefreshCw size={13} className={remoteLoading === 'update_stivie' ? 'spin-fast' : ''} />
                        <span>Actualizar STIVIE</span>
                      </button>
                    )}

                    {onRemoteAction && editingDevice.stivieInstalled && !isDeviceOnline(editingDevice) && (
                      <button
                        type="button"
                        disabled={remoteLoading !== null}
                        onClick={() => onRemoteAction(editingDevice, 'launch_stivie')}
                        className="btn-flat"
                        style={{ fontSize: '0.72rem', padding: '5px 10px', borderRadius: '8px', color: '#10b981', borderColor: 'rgba(16, 185, 129, 0.45)' }}
                      >
                        <Play size={13} />
                        <span>Lanzar STIVIE</span>
                      </button>
                    )}

                    {onToggleStivie && (
                      <button
                        type="button"
                        onClick={() => onToggleStivie(editingDevice, !editingDevice.stivieInstalled)}
                        className="btn-flat"
                        style={{ fontSize: '0.72rem', padding: '5px 10px', borderRadius: '8px' }}
                      >
                        {editingDevice.stivieInstalled ? <EyeOff size={13} /> : <CheckCircle2 size={13} />}
                        <span>{editingDevice.stivieInstalled ? 'Quitar de Mosaico' : 'Vincular a Mosaico'}</span>
                      </button>
                    )}

                    {onSelectDeviceDetails && (
                      <button
                        type="button"
                        onClick={() => { closeEditModal(); onSelectDeviceDetails(editingDevice); }}
                        className="btn-flat"
                        style={{ fontSize: '0.72rem', padding: '5px 10px', borderRadius: '8px' }}
                      >
                        <ExternalLink size={13} />
                        <span>Inventario</span>
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>

            <div
              className="modal-footer-acrylic"
              style={{
                padding: '12px 20px',
                display: 'flex',
                justifyContent: 'flex-end',
                gap: '10px'
              }}
            >
              <button type="button" onClick={closeEditModal} className="btn-flat" style={{ fontSize: '0.78rem', padding: '7px 14px' }}>
                Cancelar
              </button>
              <button type="submit" className="btn-flat btn-primary" style={{ fontSize: '0.78rem', padding: '7px 16px', fontWeight: 800 }}>
                <Check size={14} />
                <span>Guardar</span>
              </button>
            </div>
          </form>
        </div>,
        document.body
      )}

      {/* Modal de tickets activos del equipo para atenderlos directamente */}
      {(ticketsModalHost || closingTicketsModal) && createPortal(
        <div
          className={`modal-backdrop-acrylic ${closingTicketsModal ? 'closing' : ''}`}
          style={{ zIndex: 10055, padding: '16px' }}
        >
          <div
            onClick={e => e.stopPropagation()}
            className={`modal-window-acrylic ${closingTicketsModal ? 'closing' : ''}`}
            style={{
              width: '100%',
              maxWidth: '580px',
              maxHeight: '85vh',
              borderRadius: '18px',
              overflow: 'hidden',
              display: 'flex',
              flexDirection: 'column'
            }}
          >
            <div
              className="modal-header-acrylic"
              style={{
                padding: '14px 20px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '12px'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
                <div style={{
                  width: '34px',
                  height: '34px',
                  borderRadius: '9px',
                  background: 'rgba(239, 68, 68, 0.14)',
                  color: '#ef4444',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0
                }}>
                  <AlertTriangle size={17} fill="none" strokeWidth={2.2} />
                </div>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 800, fontSize: '0.96rem', color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    Tickets activos de {ticketsModalHost}
                  </div>
                  <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)' }}>
                    {modalHostTickets.length} {modalHostTickets.length === 1 ? 'incidencia pendiente' : 'incidencias pendientes'}
                  </div>
                </div>
              </div>
              <button type="button" onClick={closeTicketsModal} className="modal-close-btn" aria-label="Cerrar">
                <X size={16} />
              </button>
            </div>

            <div
              className="modal-body-scrollable"
              style={{
                padding: '16px 20px',
                display: 'flex',
                flexDirection: 'column',
                gap: '12px'
              }}
            >
              {modalHostTickets.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '28px 16px', color: 'var(--text-secondary)' }}>
                  <CheckCircle2 size={32} color="#10b981" style={{ margin: '0 auto 8px', display: 'block' }} />
                  <div style={{ fontWeight: 800, color: 'var(--text-primary)', fontSize: '0.9rem' }}>
                    Todos los tickets fueron atendidos
                  </div>
                </div>
              ) : (
                modalHostTickets.map(t => {
                  const isInProgress = t.status === 'en_progreso';
                  const isResolving = resolvingTicketId === t.id;
                  const isBusy = ticketActionBusyId === t.id;

                  return (
                    <div
                      key={t.id}
                      style={{
                        padding: '12px 14px',
                        borderRadius: '12px',
                        backgroundColor: 'var(--bg-canvas-subtle)',
                        border: '1px solid var(--border-acrylic)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '8px'
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '6px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                          <span style={{
                            fontFamily: 'JetBrains Mono, monospace',
                            fontSize: '0.7rem',
                            fontWeight: 800,
                            padding: '2px 8px',
                            borderRadius: '999px',
                            backgroundColor: 'rgba(253, 186, 48, 0.16)',
                            color: '#d97706',
                            border: '1px solid rgba(253, 186, 48, 0.4)'
                          }}>
                            {String(t.id).toUpperCase()}
                          </span>
                          <span style={{
                            fontSize: '0.68rem',
                            fontWeight: 700,
                            padding: '2px 8px',
                            borderRadius: '999px',
                            backgroundColor: isInProgress ? 'rgba(245, 158, 11, 0.14)' : 'rgba(239, 68, 68, 0.14)',
                            color: isInProgress ? '#f59e0b' : '#ef4444',
                            border: isInProgress ? '1px solid rgba(245, 158, 11, 0.35)' : '1px solid rgba(239, 68, 68, 0.35)'
                          }}>
                            {isInProgress ? 'EN ATENCIÓN' : 'ABIERTO'}
                          </span>
                          <span style={{ fontSize: '0.68rem', fontWeight: 600, color: 'var(--text-muted)' }}>
                            {t.category || 'General'}
                          </span>
                        </div>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '0.68rem', color: 'var(--text-muted)' }}>
                          <Clock size={11} />
                          <span>{new Date(t.createdAt).toLocaleDateString()} {new Date(t.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                        </span>
                      </div>

                      <div style={{ fontSize: '0.84rem', fontWeight: 700, color: 'var(--text-primary)', lineHeight: 1.4, wordBreak: 'break-word' }}>
                        {t.description}
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px', paddingTop: '4px' }}>
                        <span style={{ fontSize: '0.72rem', color: 'var(--text-secondary)' }}>
                          Reportado por: <strong>{t.userName || 'Usuario'}</strong>
                        </span>

                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          {t.status === 'abierto' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleModalTicketAction(t.id, 'en_progreso')}
                              className="btn-flat"
                              style={{ fontSize: '0.72rem', padding: '5px 10px', borderRadius: '8px', color: '#f59e0b', borderColor: 'rgba(245, 158, 11, 0.45)' }}
                            >
                              <Clock size={12} />
                              <span>Tomar Caso</span>
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => {
                              if (isResolving) {
                                setResolvingTicketId(null);
                                setTicketSolutionText('');
                              } else {
                                setResolvingTicketId(t.id);
                                setTicketSolutionText('');
                              }
                            }}
                            className="btn-flat btn-primary"
                            style={{ fontSize: '0.72rem', padding: '5px 12px', borderRadius: '8px', fontWeight: 800 }}
                          >
                            <Check size={12} />
                            <span>{isResolving ? 'Cancelar' : 'Resolver'}</span>
                          </button>
                        </div>
                      </div>

                      {isResolving && (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            handleModalTicketAction(t.id, 'resuelto', ticketSolutionText.trim() || 'Caso atendido y resuelto desde Mosaico TI.');
                          }}
                          style={{
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '8px',
                            paddingTop: '8px',
                            borderTop: '1px solid var(--border-acrylic)'
                          }}
                        >
                          <textarea
                            rows={2}
                            autoFocus
                            value={ticketSolutionText}
                            onChange={(e) => setTicketSolutionText(e.target.value)}
                            placeholder="Describe brevemente la solución aplicada..."
                            className="form-input"
                            style={{ width: '100%', boxSizing: 'border-box', padding: '8px 10px', fontSize: '0.78rem', borderRadius: '8px', resize: 'vertical' }}
                          />
                          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                            <button
                              type="submit"
                              disabled={isBusy}
                              className="btn-flat btn-primary"
                              style={{ fontSize: '0.74rem', padding: '6px 14px', fontWeight: 800 }}
                            >
                              <CheckCircle2 size={13} />
                              <span>{isBusy ? 'Guardando...' : 'Confirmar Solución'}</span>
                            </button>
                          </div>
                        </form>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            <div
              className="modal-footer-acrylic"
              style={{
                padding: '12px 20px',
                display: 'flex',
                justifyContent: 'flex-end'
              }}
            >
              <button type="button" onClick={closeTicketsModal} className="btn-flat" style={{ fontSize: '0.78rem', padding: '7px 14px' }}>
                Cerrar
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};
