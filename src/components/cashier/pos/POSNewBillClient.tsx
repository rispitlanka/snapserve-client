'use client';

import AppLoader from '@/components/common/AppLoader';
import AppHeader from '@/layout/AppHeader';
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
import ReceiptPreviewModal from './components/ReceiptPreviewModal';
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
    isPrintingReceipt,
  } = usePOSController();

  const editingLineItem = state.orderItems.find(
    (item) => item.lineId === state.editingItemLineId,
  );

  return (
    <div className="min-h-screen bg-gray-50 text-gray-900 dark:bg-gray-950 dark:text-gray-100">
      <AppSidebar overlayOnly />
      <AppHeader />
      {sidebar.isMobileOpen ? (
        <div
          className="fixed inset-0 z-40 bg-gray-900/50"
          onClick={handlers.toggleMobileSidebar}
        />
      ) : null}
      <div
        className="w-full px-2 py-3 md:px-3 md:py-4"
        suppressHydrationWarning
      >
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
          nonDineInOpenOrdersCount={derived.nonDineInOpenOrdersCount}
          orderTypeLabel={orderTypeLabel}
          onOrderTypeChange={handlers.setOrderType}
          onOpenTableModal={handlers.openTableModal}
          onWaiterChange={handlers.setSelectedWaiterId}
          onOpenCustomerModal={handlers.openCustomerModal}
          onOpenOrdersModal={handlers.openOrdersModal}
        />

        <div
          className="grid gap-2 lg:grid-cols-[200px_1fr_380px]"
          suppressHydrationWarning
        >
          <CategorySidebar
            categories={derived.categories}
            selectedCategory={state.selectedCategory}
            onSelectCategory={handlers.setSelectedCategory}
          />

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

          <div className="lg:sticky lg:top-20 lg:max-h-[calc(100dvh-6rem)] lg:overflow-hidden">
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
              customers={state.customers}
              deliveryCustomerName={state.deliveryCustomerName}
              deliveryCustomerMobile={state.deliveryCustomerMobile}
              deliveryAddress={state.deliveryAddress}
              onDeliveryCustomerNameChange={handlers.setDeliveryCustomerName}
              onDeliveryCustomerMobileChange={
                handlers.setDeliveryCustomerMobile
              }
              onDeliveryAddressChange={handlers.setDeliveryAddress}
              onUpdateQty={handlers.updateQty}
              onItemEditClick={handlers.handleItemEditClick}
              onOpenDiscountModal={handlers.openDiscountModal}
              onSaveDraft={handlers.saveCurrentAsDraftAndClear}
              onPrintKOT={handlers.printKOT}
              onPrintBill={handlers.printBill}
              canPrintKOT={derived.canPrintKOT}
              onClearOrder={handlers.clearOrder}
              onOpenPaymentModal={handlers.openPaymentModal}
              extraCharges={state.extraCharges}
              serviceChargeAmount={derived.serviceChargeAmount}
              earnedLoyaltyPoints={derived.earnedLoyaltyPoints}
              totalLoyaltyPoints={derived.totalLoyaltyPoints}
              showLoyaltyPoints={derived.showLoyaltyPoints}
              onOpenExtraChargeModal={handlers.openExtraChargeModal}
            />
          </div>
        </div>
      </div>

      <ReceiptPreviewModal
        isOpen={state.isReceiptPreviewModalOpen}
        title={state.receiptPreviewKind === 'kot' ? 'Print KOT' : 'Print Bill'}
        html={state.receiptPreviewHtml}
        isPrinting={isPrintingReceipt}
        showPreview={false}
        cancelLabel="Cancel"
        onClose={handlers.closeReceiptPreviewModal}
        onPrint={handlers.printReceiptPreview}
      />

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
        selectedTable={state.selectedTable}
        activeOrders={state.activeOrders}
        activeOrderId={state.activeOrderId}
        nonDineInOrders={derived.nonDineInOrders}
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
        isSubmitting={state.isSubmitting}
        isCreatingCustomer={isCreatingCustomer}
        onCustomerSearchChange={handlers.setCustomerSearch}
        onSelectCustomer={handlers.selectCustomer}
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
