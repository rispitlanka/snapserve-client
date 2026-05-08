import { useEffect } from "react";
import { getAuthSession, listRegisters, listStaff, listTables } from "@/lib/auth";
import { listCustomers } from "@/lib/customers";
import { listMenuItems } from "@/lib/menu";
import { getPrintTemplate } from "@/lib/printing/api";
import { cachePrintTemplates } from "@/lib/printing/storage";
import { normalizePosCustomers, normalizePosMenuItems, normalizePosWaiters, mapRestaurantTables } from "../domain/pos.normalizers";
import type { POSDispatch } from "../state/pos.reducer";

export const usePOSBootstrapData = (dispatch: POSDispatch) => {
  useEffect(() => {
    const loadItems = async () => {
      const session = getAuthSession();
      const businessId = session?.user?.restaurantId?.trim();
      const sessionRegisterName = session?.user?.register?.trim() || "";
      const sessionRegisterId = session?.user?.registerId?.trim() || session?.registerId?.trim() || "";

      dispatch({
        type: "PATCH",
        payload: {
          isHydrated: true,
          businessId: businessId || "RESTAURANT",
          sessionRegisterName,
          sessionRegisterId,
        },
      });

      if (!session?.accessToken) return;

      dispatch({ type: "PATCH", payload: { isItemsLoading: true, itemsError: "" } });
      try {
        const rows = await listMenuItems(session.accessToken);
        dispatch({ type: "PATCH", payload: { menuItems: normalizePosMenuItems(rows as unknown[]), isItemsLoading: false } });
      } catch (error) {
        dispatch({
          type: "PATCH",
          payload: {
            itemsError: error instanceof Error ? error.message : "Failed to load menu items.",
            isItemsLoading: false,
          },
        });
      }

      dispatch({ type: "PATCH", payload: { isTablesLoading: true, tablesError: "" } });
      try {
        const tableRows = await listTables(session.accessToken, session.user.restaurantId);
        dispatch({ type: "PATCH", payload: { tables: mapRestaurantTables(tableRows), isTablesLoading: false } });
      } catch (error) {
        dispatch({
          type: "PATCH",
          payload: {
            tablesError: error instanceof Error ? error.message : "Failed to load tables.",
            isTablesLoading: false,
          },
        });
      }

      try {
        const registers = await listRegisters(session.accessToken, session.user.restaurantId);
        dispatch({ type: "PATCH", payload: { registerCatalog: registers } });
      } catch {
        dispatch({ type: "PATCH", payload: { registerCatalog: [] } });
      }

      dispatch({ type: "PATCH", payload: { isCustomersLoading: true, customersError: "" } });
      try {
        const customerRows = await listCustomers(session.accessToken);
        dispatch({
          type: "PATCH",
          payload: {
            customers: normalizePosCustomers(customerRows as unknown[]),
            isCustomersLoading: false,
          },
        });
      } catch (error) {
        dispatch({
          type: "PATCH",
          payload: {
            customersError: error instanceof Error ? error.message : "Failed to load customers.",
            isCustomersLoading: false,
          },
        });
      }

      try {
        const staffRows = await listStaff(session.accessToken, session.user.restaurantId);
        dispatch({
          type: "PATCH",
          payload: {
            waitersError: "",
            waiters: normalizePosWaiters(staffRows, session.user.restaurantId),
          },
        });
      } catch (error) {
        dispatch({
          type: "PATCH",
          payload: {
            waiters: [],
            waitersError: error instanceof Error ? error.message : "Failed to load waiters.",
          },
        });
      }

      // Phase 4: Prefetch print templates at boot-up if a register is already
      // selected in the session, so the first print is served from cache.
      if (session.user.registerId || session.registerId) {
        void Promise.all([
          getPrintTemplate(session.accessToken, "BILL").catch(() => null),
          getPrintTemplate(session.accessToken, "KOT").catch(() => null),
        ]).then(([billTemplate, kotTemplate]) => {
          cachePrintTemplates({
            BILL: billTemplate?.templateHtml ?? "",
            KOT: kotTemplate?.templateHtml ?? "",
          });
        });
      }
    };

    void loadItems();
  }, [dispatch]);
};
