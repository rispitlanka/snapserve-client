import { useEffect } from 'react';
import {
  getAuthSession,
  listRegisters,
  listStaff,
  listTables,
} from '@/lib/auth';
import { listCustomers } from '@/lib/customers';
import { getDeliverySettings } from '@/lib/delivery';
import { listMenuItems } from '@/lib/menu';
import {
  fetchAndCacheRestaurantPosSettings,
  loadRestaurantPosSettingsCache,
} from '@/lib/restaurant/restaurant-pos-settings-storage';
import {
  normalizePosCustomers,
  normalizePosMenuItems,
  normalizePosWaiters,
  mapRestaurantTables,
} from '../domain/pos.normalizers';
import type { POSDispatch } from '../state/pos.reducer';

export const usePOSBootstrapData = (dispatch: POSDispatch) => {
  useEffect(() => {
    const loadItems = async () => {
      const session = getAuthSession();
      const businessId = session?.user?.restaurantId?.trim();
      const sessionRegisterName = session?.user?.register?.trim() || '';
      const sessionRegisterId =
        session?.user?.registerId?.trim() || session?.registerId?.trim() || '';
      const cachedPosSettings = businessId
        ? loadRestaurantPosSettingsCache(businessId)
        : null;

      dispatch({
        type: 'PATCH',
        payload: {
          isHydrated: true,
          businessId: businessId || 'RESTAURANT',
          restaurantName: cachedPosSettings?.restaurantName || 'our restaurant',
          sessionRegisterName,
          sessionRegisterId,
          imagePreviewOnPosScreen:
            cachedPosSettings?.imagePreviewOnPosScreen ?? true,
          brandColor: cachedPosSettings?.brandColor ?? null,
          serviceChargeEnabled:
            cachedPosSettings?.serviceChargeEnabled ?? false,
          serviceChargeType:
            cachedPosSettings?.serviceChargeType ?? 'PERCENTAGE',
          serviceChargeValue: cachedPosSettings?.serviceChargeValue ?? 0,
          loyaltyEnabled: cachedPosSettings?.loyaltyEnabled ?? false,
          loyaltyMargin: cachedPosSettings?.loyaltyMargin ?? 0,
          loyaltyPercentage: cachedPosSettings?.loyaltyPercentage ?? 0,
          defaultBillPrintType:
            cachedPosSettings?.defaultBillPrintType ?? 'HARDCOPY',
        },
      });

      if (!session?.accessToken) return;

      void fetchAndCacheRestaurantPosSettings(
        session.accessToken,
        session.user.restaurantId,
      )
        .then((settings) => {
          if (!settings) return;
          dispatch({
            type: 'PATCH',
            payload: {
              restaurantName: settings.restaurantName,
              imagePreviewOnPosScreen: settings.imagePreviewOnPosScreen,
              brandColor: settings.brandColor,
              serviceChargeEnabled: settings.serviceChargeEnabled,
              serviceChargeType: settings.serviceChargeType,
              serviceChargeValue: settings.serviceChargeValue,
              loyaltyEnabled: settings.loyaltyEnabled,
              loyaltyMargin: settings.loyaltyMargin,
              loyaltyPercentage: settings.loyaltyPercentage,
              defaultBillPrintType: settings.defaultBillPrintType,
            },
          });
        })
        .catch(() => {
          /* keep localStorage values when refresh fails */
        });

      dispatch({
        type: 'PATCH',
        payload: { isItemsLoading: true, itemsError: '' },
      });
      try {
        const rows = await listMenuItems(session.accessToken);
        dispatch({
          type: 'PATCH',
          payload: {
            menuItems: normalizePosMenuItems(rows as unknown[]),
            isItemsLoading: false,
          },
        });
      } catch (error) {
        dispatch({
          type: 'PATCH',
          payload: {
            itemsError:
              error instanceof Error
                ? error.message
                : 'Failed to load menu items.',
            isItemsLoading: false,
          },
        });
      }

      dispatch({
        type: 'PATCH',
        payload: { isTablesLoading: true, tablesError: '' },
      });
      try {
        const tableRows = await listTables(
          session.accessToken,
          session.user.restaurantId,
        );
        dispatch({
          type: 'PATCH',
          payload: {
            tables: mapRestaurantTables(tableRows),
            isTablesLoading: false,
          },
        });
      } catch (error) {
        dispatch({
          type: 'PATCH',
          payload: {
            tablesError:
              error instanceof Error ? error.message : 'Failed to load tables.',
            isTablesLoading: false,
          },
        });
      }

      try {
        const registers = await listRegisters(
          session.accessToken,
          session.user.restaurantId,
        );
        dispatch({ type: 'PATCH', payload: { registerCatalog: registers } });
      } catch {
        dispatch({ type: 'PATCH', payload: { registerCatalog: [] } });
      }

      dispatch({
        type: 'PATCH',
        payload: { isCustomersLoading: true, customersError: '' },
      });
      try {
        const customerRows = await listCustomers(session.accessToken);
        dispatch({
          type: 'PATCH',
          payload: {
            customers: normalizePosCustomers(customerRows as unknown[]),
            isCustomersLoading: false,
          },
        });
      } catch (error) {
        dispatch({
          type: 'PATCH',
          payload: {
            customersError:
              error instanceof Error
                ? error.message
                : 'Failed to load customers.',
            isCustomersLoading: false,
          },
        });
      }

      try {
        const staffRows = await listStaff(
          session.accessToken,
          session.user.restaurantId,
        );
        dispatch({
          type: 'PATCH',
          payload: {
            waitersError: '',
            waiters: normalizePosWaiters(staffRows, session.user.restaurantId),
          },
        });
      } catch (error) {
        dispatch({
          type: 'PATCH',
          payload: {
            waiters: [],
            waitersError:
              error instanceof Error
                ? error.message
                : 'Failed to load waiters.',
          },
        });
      }

      try {
        const settings = await getDeliverySettings(session.accessToken);
        dispatch({
          type: 'PATCH',
          payload: {
            deliveryZones: (settings.zones ?? []).map((zone) => ({
              id: zone.id,
              name: zone.name,
              deliveryAmount: zone.deliveryAmount,
            })),
          },
        });
      } catch {
        dispatch({ type: 'PATCH', payload: { deliveryZones: [] } });
      }
    };

    void loadItems();
  }, [dispatch]);
};
