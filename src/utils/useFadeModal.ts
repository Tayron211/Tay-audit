import { useState, useEffect, useRef, useCallback } from 'react';

const activeModalIds = new Set<symbol>();

export function syncGlobalModalBlur(modalId: symbol | boolean, shouldBeActive?: boolean) {
  if (typeof document === 'undefined') return;
  const active = typeof modalId === 'boolean' ? modalId : Boolean(shouldBeActive);
  if (typeof modalId === 'symbol') {
    if (active) {
      activeModalIds.add(modalId);
    } else {
      activeModalIds.delete(modalId);
    }
  }
  if (activeModalIds.size > 0 || (typeof modalId === 'boolean' && active)) {
    document.body.classList.add('modal-backdrop-blur-active');
    document.documentElement.setAttribute('data-modal-open', 'true');
  } else {
    document.body.classList.remove('modal-backdrop-blur-active');
    document.body.classList.remove('has-active-modal');
    document.documentElement.removeAttribute('data-modal-open');
  }
}

export function useFadeModal<T = any>(
  isOpen: boolean | T | null | undefined,
  onClose?: () => void,
  duration = 200,
  options: { isModal?: boolean } = {}
) {
  const isModal = Boolean(options?.isModal);
  const openBool = Boolean(isOpen);
  const [shouldRender, setShouldRender] = useState(openBool);
  const [isClosing, setIsClosing] = useState(false);
  const [cachedData, setCachedData] = useState<T | null>(isOpen ? (isOpen as T) : null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const modalIdRef = useRef<symbol>(Symbol('fade-modal'));
  const prevOpenRef = useRef<boolean>(openBool);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const wasOpen = prevOpenRef.current;
    prevOpenRef.current = openBool;

    if (openBool && !wasOpen) {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      setCachedData(isOpen as T);
      setShouldRender(true);
      setIsClosing(false);
    } else if (!openBool && wasOpen) {
      setIsClosing(true);
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        setShouldRender(false);
        setIsClosing(false);
        setCachedData(null);
      }, duration);
    }
  }, [openBool, isOpen, duration]);

  useEffect(() => {
    if (!isModal || typeof document === 'undefined') return;
    const isActive = shouldRender && !isClosing;
    syncGlobalModalBlur(modalIdRef.current, isActive);
  }, [shouldRender, isClosing, isModal]);

  useEffect(() => {
    const id = modalIdRef.current;
    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      if (isModal) {
        syncGlobalModalBlur(id, false);
      }
    };
  }, [isModal]);

  const requestClose = useCallback((callback?: () => void) => {
    if (isClosing) return;
    setIsClosing(true);
    if (isModal) {
      syncGlobalModalBlur(modalIdRef.current, false);
    }
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      setShouldRender(false);
      setIsClosing(false);
      setCachedData(null);
      if (callback) callback();
      if (onCloseRef.current) onCloseRef.current();
    }, duration);
  }, [isClosing, duration, isModal]);

  return {
    shouldRender,
    isClosing,
    cachedData: cachedData || (isOpen as T),
    requestClose,
    backdropClass: isClosing ? 'animate-backdrop-fade-out pointer-events-none' : 'animate-backdrop-fade',
    modalClass: isClosing ? 'animate-modal-fade-out pointer-events-none' : 'animate-modal-fade',
    dropdownClass: isClosing ? 'animate-dropdown-fade-out pointer-events-none' : 'animate-dropdown-fade',
    slideRightClass: isClosing ? 'animate-notification-slide-out pointer-events-none' : 'animate-notification-slide-in',
    slideDownClass: isClosing ? 'animate-toast-slide-up pointer-events-none' : 'animate-toast-slide-down',
  };
}
