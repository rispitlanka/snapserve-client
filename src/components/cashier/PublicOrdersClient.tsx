'use client';

import {
  AdminTableFrame,
  AdminTableSection,
} from '@/components/admin/AdminTable';
import AppLoader from '@/components/common/AppLoader';
import ClientTablePagination from '@/components/common/ClientTablePagination';
import Button from '@/components/ui/button/Button';
import { Modal } from '@/components/ui/modal';
import {
  ROLE_DASHBOARD_ROUTE,
  getAuthSession,
  type UserRole,
} from '@/lib/auth';
import { formatSaleTypeLabel } from '@/lib/format';
import {
  fetchPublicPendingOrders,
  queuePublicOrderForPos,
  declinePublicOrder,
  type PublicOrder,
} from '@/lib/public-orders';
import { useClientPagedSlice } from '@/lib/pagination/clientPaging';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import toast from 'react-hot-toast';
import PublicOrderDetailsCard from './public-orders/PublicOrderDetailsCard';

const ALLOWED_ROLES: UserRole[] = ['cashier', 'admin'];

const subscribeAuth = (onStoreChange: () => void) => {
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === 'auth_session') onStoreChange();
  };
  window.addEventListener('storage', onStorage);
  return () => window.removeEventListener('storage', onStorage);
};

const getAuthorizedRoleSnapshot = (): UserRole | '' => {
  const role = getAuthSession()?.user?.role;
  return role && ALLOWED_ROLES.includes(role) ? role : '';
};

export default function PublicOrdersClient() {
  const router = useRouter();
  const userRole = useSyncExternalStore(
    subscribeAuth,
    getAuthorizedRoleSnapshot,
    () => '',
  );
  const [orders, setOrders] = useState<PublicOrder[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [addingOrderId, setAddingOrderId] = useState<string | null>(null);
  const [decliningOrderId, setDecliningOrderId] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [viewOrder, setViewOrder] = useState<PublicOrder | null>(null);

  const handleDecline = async (order: PublicOrder) => {
    const session = getAuthSession();
    if (!session?.accessToken) return;

    const confirmDecline = window.confirm(
      'Are you sure you want to decline this order?',
    );
    if (!confirmDecline) return;

    setDecliningOrderId(order.id);
    try {
      await declinePublicOrder(session.accessToken, order.id);
      toast.success('Order declined successfully.');
      setViewOrder(null);
      void refreshOrders();
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : 'Failed to decline order.',
      );
    } finally {
      setDecliningOrderId(null);
    }
  };

  const canAddToPos = userRole === 'cashier';
  const pagedOrders = useClientPagedSlice(orders, page, pageSize);

  const refreshOrders = useCallback(async () => {
    const session = getAuthSession();
    if (!session?.accessToken) return;
    setIsLoading(true);
    try {
      const nextOrders = await fetchPublicPendingOrders(session.accessToken);
      setOrders(nextOrders);
      setPage((current) => {
        const totalPages =
          nextOrders.length === 0
            ? 1
            : Math.max(1, Math.ceil(nextOrders.length / pageSize));
        return Math.min(current, totalPages);
      });
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : 'Failed to load public orders.',
      );
    } finally {
      setIsLoading(false);
    }
  }, [pageSize]);

  useEffect(() => {
    if (!userRole) {
      const session = getAuthSession();
      if (!session) {
        router.replace('/signin');
        return;
      }
      if (session.user.role) {
        router.replace(ROLE_DASHBOARD_ROUTE[session.user.role]);
      }
      return;
    }

    let cancelled = false;
    void Promise.resolve().then(() => {
      if (!cancelled) void refreshOrders();
    });

    return () => {
      cancelled = true;
    };
  }, [userRole, refreshOrders, router]);

  const handleAddToPos = (order: PublicOrder) => {
    if (!canAddToPos) return;
    setAddingOrderId(order.id);
    queuePublicOrderForPos(order);
    router.push('/pos');
    setAddingOrderId(null);
    setViewOrder(null);
  };

  if (!userRole) {
    return <AppLoader message="Loading pending orders..." />;
  }

  const pageTitle = userRole === 'admin' ? 'Pending Summary' : 'Public Orders';
  const pageDescription =
    userRole === 'admin'
      ? 'View pending online orders placed by customers.'
      : 'Online orders waiting to be added to POS.';

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-gray-900 dark:text-white">
            {pageTitle}
          </h1>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
            {pageDescription}
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => void refreshOrders()}
          disabled={isLoading}
        >
          {isLoading ? 'Refreshing...' : 'Refresh'}
        </Button>
      </div>

      <AdminTableSection>
        <AdminTableFrame>
          <table>
            <thead>
              <tr>
                <th>Order Type</th>
                <th>Customer Name</th>
                <th>Mobile Number</th>
                <th className="text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {isLoading && orders.length === 0 ? (
                <tr>
                  <td
                    colSpan={4}
                    className="text-sm text-gray-500 dark:text-gray-400"
                  >
                    Loading pending orders...
                  </td>
                </tr>
              ) : orders.length === 0 ? (
                <tr>
                  <td
                    colSpan={4}
                    className="text-sm text-gray-500 dark:text-gray-400"
                  >
                    No pending public orders.
                  </td>
                </tr>
              ) : (
                pagedOrders.slice.map((order) => (
                  <tr key={order.id}>
                    <td className="text-sm text-gray-800 dark:text-gray-100">
                      {formatSaleTypeLabel(order.saleType)}
                    </td>
                    <td className="text-sm text-gray-800 dark:text-gray-100">
                      {order.customerName || '—'}
                    </td>
                    <td className="text-sm text-gray-600 dark:text-gray-300">
                      {order.customerMobile || '—'}
                    </td>
                    <td className="text-right">
                      <div className="flex flex-wrap justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setViewOrder(order)}
                          className="rounded-md border border-gray-300 px-2.5 py-1 text-xs text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800"
                        >
                          View
                        </button>
                        {canAddToPos ? (
                          <>
                            <button
                              type="button"
                              onClick={() => handleDecline(order)}
                              disabled={
                                addingOrderId === order.id ||
                                decliningOrderId === order.id
                              }
                              className="rounded-md border border-red-200 bg-red-50/50 px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-60 dark:border-red-900/40 dark:bg-red-950/10 dark:text-red-400 dark:hover:bg-red-950/20"
                            >
                              {decliningOrderId === order.id
                                ? 'Declining...'
                                : 'Decline'}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleAddToPos(order)}
                              disabled={
                                addingOrderId === order.id ||
                                decliningOrderId === order.id
                              }
                              className="rounded-md border border-brand-300 bg-brand-50 px-2.5 py-1 text-xs font-medium text-brand-700 hover:bg-brand-100 disabled:cursor-not-allowed disabled:opacity-60 dark:border-brand-500/40 dark:bg-brand-500/10 dark:text-brand-300 dark:hover:bg-brand-500/20"
                            >
                              {addingOrderId === order.id
                                ? 'Opening...'
                                : 'Add to POS'}
                            </button>
                          </>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </AdminTableFrame>

        {orders.length > 0 ? (
          <ClientTablePagination
            page={pagedOrders.safePage}
            totalPages={pagedOrders.totalPages}
            totalItems={pagedOrders.total}
            pageSize={pageSize}
            rangeFrom={pagedOrders.rangeFrom}
            rangeTo={pagedOrders.rangeTo}
            onPageChange={setPage}
            onPageSizeChange={(size) => {
              setPageSize(size);
              setPage(1);
            }}
            disabled={isLoading}
          />
        ) : null}
      </AdminTableSection>

      <Modal
        isOpen={Boolean(viewOrder)}
        onClose={() => setViewOrder(null)}
        className="max-w-2xl p-5 sm:p-6"
      >
        {viewOrder ? (
          <>
            <div className="pr-8">
              <h2 className="text-xl font-semibold text-gray-900 dark:text-white">
                Order details
              </h2>
              <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
                {canAddToPos
                  ? 'Review the full order before adding it to POS.'
                  : 'Review the customer and item details for this pending order.'}
              </p>
            </div>
            <div className="mt-4">
              <PublicOrderDetailsCard order={viewOrder} compact />
            </div>
            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setViewOrder(null)}
              >
                Close
              </Button>
              {canAddToPos ? (
                <>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => handleDecline(viewOrder)}
                    disabled={
                      addingOrderId === viewOrder.id ||
                      decliningOrderId === viewOrder.id
                    }
                    className="!text-red-600 hover:!bg-red-50 dark:!text-red-400 dark:hover:!bg-red-950/20"
                  >
                    {decliningOrderId === viewOrder.id
                      ? 'Declining...'
                      : 'Decline'}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => handleAddToPos(viewOrder)}
                    disabled={
                      addingOrderId === viewOrder.id ||
                      decliningOrderId === viewOrder.id
                    }
                  >
                    {addingOrderId === viewOrder.id
                      ? 'Opening POS...'
                      : 'Add to POS'}
                  </Button>
                </>
              ) : null}
            </div>
          </>
        ) : null}
      </Modal>
    </div>
  );
}
