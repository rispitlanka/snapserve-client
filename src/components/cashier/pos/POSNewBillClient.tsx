'use client';

import AppLoader from '@/components/common/AppLoader';
import AppSidebar from '@/layout/AppSidebar';
import {
  ROLE_DASHBOARD_ROUTE,
  getAuthSession,
  type UserRole,
} from '@/lib/auth';
import { formatLkr } from '@/lib/format';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import CategorySidebar, { CategoryChipBar } from './components/CategorySidebar';
import MenuGrid from './components/MenuGrid';
import OrderPanel from './components/OrderPanel';
import POSHeader from './components/POSHeader';
import POSModals from './components/POSModals';
import { addonsToIds } from './domain/item-configuration';
import { usePOSController } from './hooks/usePOSController';

function POSNewBillScreen() {
  const {
    state,
    derived,
    handlers,
    sidebar,
    orderTypeLabel,
    tableStatusClass,
    isCreatingCustomer,
    prePaymentBillModal,
    closePrePaymentBillModal,
    sendSoftCopyBillPrePayment,
    printHardCopyPrePayment,
    postPaymentBillModal,
    closePostPaymentBillModal,
    sendSoftCopyBill,
    printHardCopyPostPayment,
  } = usePOSController();

  const editingLineItem = state.orderItems.find(
    (item) => item.lineId === state.editingItemLineId,
  );

  // A saved order with every line removed must still be clearable.
  const activeBackendOrderId =
    state.activeOrders
      .find((order) => order.id === state.activeOrderId)
      ?.backendOrderId?.trim() ?? '';

  const takeawayDeliveryOpenOrdersCount =
    derived.deliveryOpenOrdersCount + derived.takeawayOpenOrdersCount;
  const openOrdersCountForType =
    state.orderType === 'DINEIN'
      ? derived.dineInOpenOrdersCount
      : takeawayDeliveryOpenOrdersCount;

  const handleViewAllOrders = useCallback(() => {
    if (state.orderType === 'DINEIN') {
      handlers.openTableModal();
      return;
    }
    handlers.openOrdersModal();
  }, [handlers, state.orderType]);

  // Phone-only order bottom sheet; `data-open` has no effect at other sizes.
  const [isOrderSheetOpen, setIsOrderSheetOpen] = useState(false);
  const orderLineCount = state.orderItems.length;
  const [prevOrderLineCount, setPrevOrderLineCount] = useState(orderLineCount);
  if (prevOrderLineCount !== orderLineCount) {
    setPrevOrderLineCount(orderLineCount);
    // Order was paid, submitted or cleared — drop back to the menu.
    if (orderLineCount === 0) setIsOrderSheetOpen(false);
  }

  useEffect(() => {
    if (!isOrderSheetOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsOrderSheetOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOrderSheetOpen]);

  return (
    <div className="flex h-dvh max-h-dvh flex-col overflow-hidden bg-gray-50 text-gray-900 dark:bg-gray-950 dark:text-gray-100">
      <AppSidebar overlayOnly />
      {sidebar.isMobileOpen ? (
        <div
          className="fixed inset-0 z-40 bg-gray-900/50"
          onClick={handlers.toggleMobileSidebar}
        />
      ) : null}
      <div
        className="flex min-h-0 flex-1 flex-col overflow-hidden px-1.5 py-1 md:px-2 md:py-1.5"
        suppressHydrationWarning
      >
        <div className="shrink-0">
          <POSHeader
            businessId={state.businessId}
            resolvedRegisterId={derived.resolvedRegisterId}
            registerDisplayLabel={derived.registerDisplayLabel}
            orderType={state.orderType}
            selectedTableName={derived.selectedTableName}
            selectedWaiterId={state.selectedWaiterId}
            waiters={state.waiters}
            waitersError={state.waitersError}
            dineInOpenOrdersCount={derived.dineInOpenOrdersCount}
            takeawayDeliveryOpenOrdersCount={takeawayDeliveryOpenOrdersCount}
            orderTypeLabel={orderTypeLabel}
            isSidebarOpen={sidebar.isMobileOpen}
            onToggleSidebar={handlers.toggleMobileSidebar}
            onOrderTypeChange={handlers.setOrderType}
            onOpenTableModal={handlers.openTableModal}
            onWaiterChange={handlers.setSelectedWaiterId}
            onOpenCustomerModal={handlers.openCustomerModal}
            onOpenOrdersModal={handlers.openOrdersModal}
            discountLocked={state.orderItems.length === 0}
            orderActionLocked={
              !state.isHydrated ||
              state.orderItems.length === 0 ||
              state.isSubmitting
            }
            clearLocked={
              !state.isHydrated ||
              state.isSubmitting ||
              (state.orderItems.length === 0 && !activeBackendOrderId)
            }
            canPrintKOT={derived.canPrintKOT}
            onOpenDiscountModal={handlers.openDiscountModal}
            onOpenExtraChargeModal={handlers.openExtraChargeModal}
            onPrintKOT={handlers.printKOT}
            onPrintBill={handlers.printBill}
            onClearOrder={handlers.clearOrder}
          />
        </div>

        <div
          className="mt-1 grid min-h-0 flex-1 grid-cols-[200px_1fr_380px] gap-2 overflow-hidden overscroll-contain max-lg:grid-rows-[minmax(0,1fr)] pos-tablet-l:grid-cols-[150px_minmax(0,1fr)_420px] min-[1280px]:max-[1367px]:grid-cols-[170px_minmax(0,1fr)_450px] pos-tablet-p:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] pos-mobile-l:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] pos-split:gap-1.5 pos-phone:grid-cols-1"
          suppressHydrationWarning
        >
          <div className="h-full min-h-0 overflow-hidden max-lg:hidden">
            <CategorySidebar
              categories={derived.categories}
              selectedCategory={state.selectedCategory}
              onSelectCategory={handlers.setSelectedCategory}
            />
          </div>

          <div className="min-h-0 overflow-hidden lg:h-full">
            <MenuGrid
              categoryBar={
                <CategoryChipBar
                  categories={derived.categories}
                  selectedCategory={state.selectedCategory}
                  onSelectCategory={handlers.setSelectedCategory}
                />
              }
              searchQuery={state.searchQuery}
              itemsError={state.itemsError}
              isItemsLoading={state.isItemsLoading}
              filteredItems={derived.filteredItems}
              showItemImages={state.imagePreviewOnPosScreen}
              brandColor={state.brandColor}
              onSearchQueryChange={handlers.setSearchQuery}
              onMenuItemClick={handlers.handleMenuItemClick}
            />
          </div>

          <div
            id="pos-order-sheet"
            data-open={isOrderSheetOpen}
            role={isOrderSheetOpen ? 'dialog' : undefined}
            aria-label={isOrderSheetOpen ? 'Current order' : undefined}
            className="min-h-0 overflow-hidden lg:h-full pos-phone:invisible pos-phone:fixed pos-phone:inset-x-0 pos-phone:bottom-0 pos-phone:z-35 pos-phone:flex pos-phone:h-[92dvh] pos-phone:translate-y-full pos-phone:flex-col pos-phone:rounded-t-2xl pos-phone:border-t pos-phone:border-border-default pos-phone:bg-surface-base pos-phone:pb-[env(safe-area-inset-bottom)] pos-phone:shadow-2xl pos-phone:transition-[transform,visibility] pos-phone:duration-300 pos-phone:ease-out pos-phone:data-[open=true]:visible pos-phone:data-[open=true]:translate-y-0"
          >
            <div className="hidden shrink-0 items-center justify-between gap-2 px-3 pt-2 pos-phone:flex">
              <span
                aria-hidden
                className="absolute left-1/2 top-1.5 h-1 w-10 -translate-x-1/2 rounded-full bg-border-strong"
              />
              <p className="text-sm font-semibold text-content-primary">
                Order ticket
              </p>
              <button
                type="button"
                onClick={() => setIsOrderSheetOpen(false)}
                aria-label="Close order"
                className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-surface-subtle text-content-secondary transition hover:bg-surface-raised"
              >
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  aria-hidden
                >
                  <path
                    d="M6 9l6 6 6-6"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </button>
            </div>
            <div className="h-full pos-phone:min-h-0 pos-phone:flex-1">
              <OrderPanel
                activeOrder={derived.activeOrder}
                orderItems={state.orderItems}
                subtotal={derived.subtotal}
                discountType={state.discountType}
                discountPercent={state.discountPercent}
                discountFixedAmount={state.discountFixedAmount}
                discountAmount={derived.discountAmount}
                discountReason={state.discountReason}
                vatAmount={derived.vatAmount}
                total={derived.total}
                isHydrated={state.isHydrated}
                isSubmitting={state.isSubmitting}
                orderType={state.orderType}
                resolvedRegisterId={derived.resolvedRegisterId}
                selectedCustomer={state.selectedCustomer}
                deliveryCustomerName={state.deliveryCustomerName}
                deliveryCustomerMobile={state.deliveryCustomerMobile}
                deliveryAddress={state.deliveryAddress}
                deliveryZones={state.deliveryZones}
                deliveryZoneId={state.deliveryZoneId}
                deliveryZoneName={state.deliveryZoneName}
                deliveryChargeAmount={derived.deliveryChargeAmount}
                includeDeliveryChargeInSale={
                  derived.includeDeliveryChargeInSale
                }
                onDeliveryZoneChange={handlers.setDeliveryZoneId}
                onUpdateQty={handlers.updateQty}
                onItemEditClick={handlers.handleItemEditClick}
                onOpenCustomerModal={handlers.openCustomerModal}
                onClearCustomer={handlers.clearCustomer}
                onSaveDraft={handlers.saveCurrentAsDraftAndClear}
                onOpenPaymentModal={handlers.openPaymentModal}
                extraCharges={state.extraCharges}
                serviceChargeAmount={derived.serviceChargeAmount}
                openOrdersCount={openOrdersCountForType}
                onViewAllOrders={handleViewAllOrders}
              />
            </div>
          </div>
        </div>

        <div className="hidden shrink-0 pt-1.5 pb-[max(0.25rem,env(safe-area-inset-bottom))] pos-phone:block">
          <button
            type="button"
            onClick={() => setIsOrderSheetOpen(true)}
            aria-controls="pos-order-sheet"
            aria-expanded={isOrderSheetOpen}
            className="flex min-h-14 w-full touch-manipulation items-center justify-between gap-3 rounded-xl bg-brand-primary px-3 text-content-on-brand shadow-lg transition active:scale-[0.99]"
          >
            <span className="flex min-w-0 items-center gap-2">
              <span className="inline-flex h-8 min-w-8 items-center justify-center rounded-full bg-white/20 px-2 text-sm font-bold tabular-nums">
                {orderLineCount}
              </span>
              <span className="truncate text-sm font-medium">
                {orderLineCount === 1 ? 'item' : 'items'}
              </span>
            </span>
            <span className="shrink-0 rounded-lg bg-white/15 px-3 py-2 text-sm font-semibold tabular-nums">
              View Order ({formatLkr(derived.total)})
            </span>
          </button>
        </div>
      </div>

      {isOrderSheetOpen ? (
        <div
          aria-hidden
          className="fixed inset-0 z-30 hidden bg-gray-900/50 pos-phone:block"
          onClick={() => setIsOrderSheetOpen(false)}
        />
      ) : null}

      <POSModals
        isCustomerModalOpen={state.isCustomerModalOpen}
        isTableModalOpen={state.isTableModalOpen}
        isOrdersModalOpen={state.isOrdersModalOpen}
        isDiscountModalOpen={state.isDiscountModalOpen}
        isItemOptionsModalOpen={state.isItemOptionsModalOpen}
        isPaymentModalOpen={state.isPaymentModalOpen}
        customersError={state.customersError}
        isCustomersLoading={state.isCustomersLoading}
        filteredCustomers={derived.filteredCustomers}
        customerSearch={state.customerSearch}
        tablesError={state.tablesError}
        isTablesLoading={state.isTablesLoading}
        tables={state.tables}
        tableStatusClass={tableStatusClass}
        occupiedDineInTableIds={derived.occupiedDineInTableIds}
        dineInOrdersByTableId={derived.dineInOrdersByTableId}
        selectedTable={state.selectedTable}
        activeOrders={state.activeOrders}
        activeOrderId={state.activeOrderId}
        deliveryOrders={derived.deliveryOrders}
        takeawayOrders={derived.takeawayOrders}
        unassignedDineInOrders={derived.unassignedDineInOrders}
        subtotal={derived.subtotal}
        total={derived.total}
        orderItems={state.orderItems}
        discountType={state.discountType}
        discountPercent={state.discountPercent}
        discountFixedAmount={state.discountFixedAmount}
        discountAmount={derived.discountAmount}
        discountReason={state.discountReason}
        selectedMenuItem={state.selectedMenuItem}
        selectedVariantId={state.selectedVariantId}
        editingItemLineId={state.editingItemLineId}
        editQuantity={state.editQuantity}
        initialAddonIds={
          editingLineItem
            ? addonsToIds(editingLineItem.addons ?? [])
            : undefined
        }
        initialNotes={editingLineItem?.notes}
        initialUnitPrice={editingLineItem?.price}
        isSubmitting={state.isSubmitting}
        isCreatingCustomer={isCreatingCustomer}
        orderType={state.orderType}
        draftCustomerName={
          state.selectedCustomer?.name?.trim() || state.deliveryCustomerName
        }
        draftCustomerMobile={
          state.selectedCustomer?.mobileNumber?.trim() ||
          state.deliveryCustomerMobile
        }
        draftCustomerAddress={
          state.selectedCustomer?.address?.trim() || state.deliveryAddress
        }
        onCustomerSearchChange={handlers.setCustomerSearch}
        onSelectCustomer={handlers.selectCustomer}
        onClearCustomer={handlers.clearCustomer}
        onCreateCustomer={handlers.createCustomer}
        onCloseCustomerModal={handlers.closeCustomerModal}
        onCloseTableModal={handlers.closeTableModal}
        onSwitchDraftOrder={handlers.switchDraftOrder}
        onSelectTable={handlers.selectTable}
        onCloseOrdersModal={handlers.closeOrdersModal}
        onCloseDiscountModal={handlers.closeDiscountModal}
        onDiscountReasonChange={handlers.setDiscountReason}
        onApplyOrderDiscount={handlers.applyOrderDiscountPanel}
        onApplyItemDiscount={handlers.applyItemDiscountPanel}
        onCloseItemOptionsModal={handlers.closeItemOptionsModal}
        onSubmitItemConfigurations={handlers.submitItemConfigurations}
        onClosePaymentModal={handlers.closePaymentModal}
        onPay={handlers.pay}
        showDeliveryChargeToggle={
          state.orderType === 'DELIVERY' && derived.deliveryChargeAmount > 0
        }
        deliveryChargeAmount={derived.deliveryChargeAmount}
        includeDeliveryChargeInSale={derived.includeDeliveryChargeInSale}
        onIncludeDeliveryChargeInSaleChange={
          handlers.setIncludeDeliveryChargeInSale
        }
        isExtraChargeModalOpen={state.isExtraChargeModalOpen}
        extraCharges={state.extraCharges}
        onCloseExtraChargeModal={handlers.closeExtraChargeModal}
        onApplyExtraCharges={handlers.applyExtraCharges}
        prePaymentBillModal={prePaymentBillModal}
        defaultBillPrintType={state.defaultBillPrintType}
        onClosePrePaymentBillModal={closePrePaymentBillModal}
        onSendSoftCopyPrePayment={sendSoftCopyBillPrePayment}
        onPrintHardCopyPrePayment={printHardCopyPrePayment}
        postPaymentBillModal={postPaymentBillModal}
        onClosePostPaymentBillModal={closePostPaymentBillModal}
        onSendSoftCopy={sendSoftCopyBill}
        onPrintHardCopyPostPayment={printHardCopyPostPayment}
      />
    </div>
  );
}

export default function POSNewBillClient() {
  const router = useRouter();

  const subscribeAuthSession = useCallback(() => () => undefined, []);

  const authRole = useSyncExternalStore<UserRole | ''>(
    subscribeAuthSession,
    () => getAuthSession()?.user?.role ?? '',
    () => '',
  );

  useEffect(() => {
    if (!authRole) {
      if (!getAuthSession()) router.replace('/signin');
      return;
    }
    if (authRole !== 'cashier') {
      router.replace(ROLE_DASHBOARD_ROUTE[authRole]);
    }
  }, [authRole, router]);

  if (authRole !== 'cashier') {
    return <AppLoader message="Loading POS..." />;
  }

  return <POSNewBillScreen />;
}
