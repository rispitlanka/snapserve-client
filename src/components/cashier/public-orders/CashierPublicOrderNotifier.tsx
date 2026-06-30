'use client';

import { AUTH_STORAGE_KEY, getAuthSession } from '@/lib/auth';
import {
  fetchPublicPendingOrders,
  playPublicOrderNotificationSound,
  queuePublicOrderForPos,
  declinePublicOrder,
  type PublicOrder,
} from '@/lib/public-orders';
import { useRouter } from 'next/navigation';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import toast from 'react-hot-toast';
import PublicOrderPopupModal from './PublicOrderPopupModal';

const POLL_INTERVAL_MS = 3_000;

const subscribeAuth = (onStoreChange: () => void) => {
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === AUTH_STORAGE_KEY) onStoreChange();
  };
  window.addEventListener('storage', onStorage);
  return () => window.removeEventListener('storage', onStorage);
};

const getCashierSnapshot = () => {
  const role = getAuthSession()?.user?.role ?? '';
  return role === 'cashier' ? 'cashier' : '';
};

export default function CashierPublicOrderNotifier() {
  const router = useRouter();
  const isCashier = useSyncExternalStore(
    subscribeAuth,
    getCashierSnapshot,
    () => '',
  );

  const knownOrderIdsRef = useRef<Set<string>>(new Set());
  const hasSeededRef = useRef(false);
  const popupQueueRef = useRef<PublicOrder[]>([]);

  const [popupOrder, setPopupOrder] = useState<PublicOrder | null>(null);
  const [isPopupOpen, setIsPopupOpen] = useState(false);
  const [isAddingToPos, setIsAddingToPos] = useState(false);

  const showNextPopup = useCallback(() => {
    const next = popupQueueRef.current.shift() ?? null;
    if (!next) {
      setPopupOrder(null);
      setIsPopupOpen(false);
      return;
    }
    setPopupOrder(next);
    setIsPopupOpen(true);
  }, []);

  const enqueuePopups = useCallback(
    (orders: PublicOrder[]) => {
      if (orders.length === 0) return;
      popupQueueRef.current.push(...orders);
      if (!isPopupOpen) showNextPopup();
    },
    [isPopupOpen, showNextPopup],
  );

  const pollOrders = useCallback(async () => {
    const session = getAuthSession();
    if (!session?.accessToken) return;

    try {
      const orders = await fetchPublicPendingOrders(session.accessToken);
      const currentIds = new Set(orders.map((order) => order.id));

      if (!hasSeededRef.current) {
        knownOrderIdsRef.current = currentIds;
        hasSeededRef.current = true;
        return;
      }

      const newOrders = orders.filter(
        (order) => !knownOrderIdsRef.current.has(order.id),
      );
      knownOrderIdsRef.current = currentIds;

      if (newOrders.length === 0) return;

      for (let index = 0; index < newOrders.length; index += 1) {
        playPublicOrderNotificationSound();
      }
      enqueuePopups(newOrders);
    } catch {
      // Silent polling failure — cashier can still open the public orders page manually.
    }
  }, [enqueuePopups]);

  useEffect(() => {
    if (!isCashier) {
      hasSeededRef.current = false;
      knownOrderIdsRef.current = new Set();
      popupQueueRef.current = [];
      return;
    }

    void pollOrders();
    const timer = window.setInterval(() => {
      void pollOrders();
    }, POLL_INTERVAL_MS);

    return () => window.clearInterval(timer);
  }, [isCashier, pollOrders]);

  const [isDeclining, setIsDeclining] = useState(false);

  const handleClosePopup = () => {
    setIsPopupOpen(false);
    setPopupOrder(null);
    window.setTimeout(showNextPopup, 180);
  };

  const handleAddToPos = (order: PublicOrder) => {
    setIsAddingToPos(true);
    queuePublicOrderForPos(order);
    router.push('/pos');
    handleClosePopup();
    setIsAddingToPos(false);
  };

  const handleDecline = async (order: PublicOrder) => {
    const session = getAuthSession();
    if (!session?.accessToken) return;

    const confirmDecline = window.confirm(
      'Are you sure you want to decline this order?',
    );
    if (!confirmDecline) return;

    setIsDeclining(true);
    try {
      await declinePublicOrder(session.accessToken, order.id);
      toast.success('Order declined successfully.');
      handleClosePopup();
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : 'Failed to decline order.',
      );
    } finally {
      setIsDeclining(false);
    }
  };

  if (!isCashier) return null;

  return (
    <PublicOrderPopupModal
      order={popupOrder}
      isOpen={isPopupOpen}
      isAddingToPos={isAddingToPos}
      isDeclining={isDeclining}
      onClose={handleClosePopup}
      onAddToPos={handleAddToPos}
      onDecline={handleDecline}
      onViewAll={() => {
        handleClosePopup();
        router.push('/public-orders');
      }}
    />
  );
}
