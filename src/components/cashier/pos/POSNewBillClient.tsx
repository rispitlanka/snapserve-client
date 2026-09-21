'use client';

import AppLoader from '@/components/common/AppLoader';
import AppSidebar from '@/layout/AppSidebar';
import {
  ROLE_DASHBOARD_ROUTE,
  getAuthSession,
  type UserRole,
} from '@/lib/auth';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useSyncExternalStore } from 'react';
import CategorySidebar from './components/CategorySidebar';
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
  } = usePOSController();

  const editingLineItem = state.orderItems.find(
    (item) => item.lineId === state.editingItemLineId,
  );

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
          />
        </div>

        <div
          className="mt-1 grid min-h-0 flex-1 gap-2 overflow-hidden max-[699px]:grid-rows-[auto_minmax(0,1fr)_minmax(38vh,42%)] min-[700px]:overflow-y-auto min-[700px]:overscroll-contain lg:grid-cols-[200px_1fr_380px] lg:overflow-hidden"
          suppressHydrationWarning
        >
          <div className="min-h-0 overflow-hidden max-[699px]:overflow-visible lg:h-full">
            <CategorySidebar
              categories={derived.categories}
              selectedCategory={state.selectedCategory}
              onSelectCategory={handlers.setSelectedCategory}
            />
          </div>

          <div className="min-h-0 overflow-hidden lg:h-full">
            <MenuGrid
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

          <div className="min-h-0 overflow-hidden lg:h-full">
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
              includeDeliveryChargeInSale={derived.includeDeliveryChargeInSale}
              onDeliveryZoneChange={handlers.setDeliveryZoneId}
              onUpdateQty={handlers.updateQty}
              onItemEditClick={handlers.handleItemEditClick}
              onOpenCustomerModal={handlers.openCustomerModal}
              onClearCustomer={handlers.clearCustomer}
              onOpenDiscountModal={handlers.openDiscountModal}
              onSaveDraft={handlers.saveCurrentAsDraftAndClear}
              onPrintKOT={handlers.printKOT}
              onPrintBill={handlers.printBill}
              canPrintKOT={derived.canPrintKOT}
              onClearOrder={handlers.clearOrder}
              onOpenPaymentModal={handlers.openPaymentModal}
              extraCharges={state.extraCharges}
              serviceChargeAmount={derived.serviceChargeAmount}
              onOpenExtraChargeModal={handlers.openExtraChargeModal}
              openOrdersCount={openOrdersCountForType}
              onViewAllOrders={handleViewAllOrders}
            />
          </div>
        </div>
      </div>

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
