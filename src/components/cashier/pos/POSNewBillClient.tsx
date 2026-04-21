"use client";

import { useEffect, useMemo, useState } from "react";
import toast from "react-hot-toast";
import Button from "@/components/ui/button/Button";
import Input from "@/components/form/input/InputField";
import { Modal } from "@/components/ui/modal";
import { useSidebar } from "@/context/SidebarContext";
import { getAuthSession, listStaff, listTables, parseAuthSession, saveAuthSession, selectRegister, type RestaurantTable, type Staff } from "@/lib/auth";
import { listCustomers } from "@/lib/customers";
import { listMenuItems } from "@/lib/menu";
import { createSaleOrder } from "@/lib/sales/api";
import AppSidebar from "@/layout/AppSidebar";
import type { CustomerChoice, MenuItem, MenuItemAddon, MenuItemVariant, OrderItem } from "./types";

type OrderType = "DINEIN" | "TAKEAWAY" | "DELIVERY";
type PaymentMethod = "CASH" | "CARD" | "BANK_TRANSFER" | "CREDIT";
type TableStatus = "AVAILABLE" | "OCCUPIED" | "INACTIVE";
type PosTable = { id: string; name: string; status: TableStatus };
type ActiveDraftOrder = {
  id: string;
  label: string;
  orderType: OrderType;
  selectedTable: string;
  selectedWaiter: string;
  selectedCustomer: CustomerChoice | null;
  orderItems: OrderItem[];
  discountPercent: number;
  discountInput: string;
};

const orderTypeLabel: Record<OrderType, string> = {
  DINEIN: "Dine-In",
  TAKEAWAY: "Take-Away",
  DELIVERY: "Delivery",
};

const ORDER_TYPE_TO_API = {
  DINEIN: "DINEIN",
  TAKEAWAY: "TAKE_AWAY",
  DELIVERY: "TAKE_AWAY", // Backend currently validates only DINEIN and TAKE_AWAY.
} as const satisfies Record<OrderType, string>;

const PAYMENT_METHOD_TO_API = {
  CASH: "CASH",
  CARD: "CARD",
  BANK_TRANSFER: "BANK",
  CREDIT: "CASH", // Backend does not accept CREDIT enum; credit behavior uses paymentStatus.
} as const satisfies Record<PaymentMethod, string>;

const tableStatusClass: Record<TableStatus, string> = {
  AVAILABLE: "border-success-500/70 bg-success-500/10 text-success-500",
  OCCUPIED: "border-error-500/70 bg-error-500/10 text-error-500",
  INACTIVE: "border-gray-500/60 bg-gray-500/10 text-gray-500",
};

const SERVICE_CHARGE_PERCENT = 5;
const VAT_PERCENT = 5;

const textField = (row: Record<string, unknown>, keys: string[]): string => {
  for (const key of keys) {
    const v = row[key];
    if (typeof v === "string" && v.trim()) return v.trim();
    if (typeof v === "number" && Number.isFinite(v)) return String(v);
  }
  return "";
};

const numberField = (row: Record<string, unknown>, keys: string[]): number => {
  for (const key of keys) {
    const v = row[key];
    if (typeof v === "number" && Number.isFinite(v)) return v;
    if (typeof v === "string" && v.trim()) {
      const n = Number(v);
      if (Number.isFinite(n)) return n;
    }
  }
  return 0;
};

const boolField = (row: Record<string, unknown>, keys: string[], fallback = true): boolean => {
  for (const key of keys) {
    const v = row[key];
    if (typeof v === "boolean") return v;
    if (v === 1 || v === "1" || v === "true") return true;
    if (v === 0 || v === "0" || v === "false") return false;
  }
  return fallback;
};

const sellingPriceFromRow = (row: Record<string, unknown>): number => {
  const direct = numberField(row, ["sellingPrice", "selling_price", "price", "salePrice", "menuPrice", "menu_price"]);
  if (direct > 0) return direct;

  const variantsRaw = row.varients ?? row.variants;
  if (Array.isArray(variantsRaw) && variantsRaw.length > 0) {
    const first = variantsRaw[0];
    if (first && typeof first === "object" && !Array.isArray(first)) {
      const variantPrice = numberField(first as Record<string, unknown>, ["varientPrice", "variantPrice", "price"]);
      if (variantPrice > 0) return variantPrice;
    }
  }

  return numberField(row, ["cost", "baseCost"]);
};

const normalizeVariants = (row: Record<string, unknown>): MenuItemVariant[] => {
  const raw = row.varients ?? row.variants;
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((entry): entry is Record<string, unknown> => typeof entry === "object" && entry !== null && !Array.isArray(entry))
    .map((entry, index) => {
      const id = textField(entry, ["id", "variantId", "varientId"]) || `variant-${index + 1}`;
      const nestedVariant =
        entry.variant && typeof entry.variant === "object" && !Array.isArray(entry.variant)
          ? (entry.variant as Record<string, unknown>)
          : null;
      const name =
        textField(entry, ["name", "variantName", "varientName"]) ||
        (nestedVariant ? textField(nestedVariant, ["name", "variantName", "varientName"]) : "") ||
        id;
      const price = numberField(entry, ["varientPrice", "variantPrice", "price", "sellingPrice"]);
      const isDefault = boolField(entry, ["isDefault", "default", "is_default"], false);
      return { id, name, price, isDefault };
    });
};

const normalizeAddons = (row: Record<string, unknown>): MenuItemAddon[] => {
  const raw = row.addons ?? row.addOns ?? row.add_on;
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((entry): entry is Record<string, unknown> => typeof entry === "object" && entry !== null && !Array.isArray(entry))
    .map((entry, index) => {
      const id = textField(entry, ["id", "addonId"]) || `addon-${index + 1}`;
      const nestedAddon =
        entry.addon && typeof entry.addon === "object" && !Array.isArray(entry.addon)
          ? (entry.addon as Record<string, unknown>)
          : null;
      const name =
        textField(entry, ["name", "addonName"]) ||
        (nestedAddon ? textField(nestedAddon, ["name", "addonName"]) : "") ||
        id;
      return {
        id,
        name,
        price: numberField(entry, ["addonsPrice", "addonPrice", "price", "sellingPrice"]),
      };
    });
};

const normalizePosMenuItems = (rawRows: unknown[]): MenuItem[] => {
  return rawRows
    .filter((row): row is Record<string, unknown> => typeof row === "object" && row !== null && !Array.isArray(row))
    .map((row, idx) => {
      const id = textField(row, ["id", "menuItemId", "itemId"]) || `menu-${idx + 1}`;
      const name = textField(row, ["name", "title", "itemName", "menuItemName"]) || `Item ${idx + 1}`;
      let category = textField(row, ["categoryName", "category", "groupName"]);
      if (!category && row.category && typeof row.category === "object" && !Array.isArray(row.category)) {
        category = textField(row.category as Record<string, unknown>, ["name", "categoryName"]);
      }
      const isActive = boolField(row, ["status", "active", "isActive"], true);
      const variants = normalizeVariants(row);
      const addons = normalizeAddons(row);
      const defaultVariant = variants.find((variant) => variant.isDefault);
      return {
        id,
        name,
        category: category || "Uncategorized",
        price: defaultVariant?.price || sellingPriceFromRow(row),
        imageUrl: textField(row, ["menuImage", "image", "imageUrl", "photo"]),
        variants,
        addons,
        _active: isActive,
      };
    })
    .filter((item) => (item as MenuItem & { _active?: boolean })._active !== false)
    .map((item) => {
      const { _active, ...clean } = item as MenuItem & { _active?: boolean };
      void _active;
      return clean;
    });
};

const normalizePosCustomers = (rawRows: unknown[]): CustomerChoice[] =>
  rawRows
    .filter((row): row is Record<string, unknown> => typeof row === "object" && row !== null && !Array.isArray(row))
    .map((row, idx) => {
      const id = textField(row, ["id", "_id", "customerId", "customer_id"]) || `customer-${idx + 1}`;
      const name =
        textField(row, ["name", "customerName", "displayName"]) ||
        textField(row, ["mobileNumber", "phone", "contactNumber"]) ||
        "Unnamed Customer";
      const mobileNumber = textField(row, ["mobileNumber", "phone", "contactNumber", "mobile"]) || "No mobile";
      return { id, name, mobileNumber };
    });

const getSessionUserId = (): string => {
  const session = getAuthSession() as unknown;
  if (!session || typeof session !== "object") return "";
  const root = session as Record<string, unknown>;
  const user = root.user && typeof root.user === "object" ? (root.user as Record<string, unknown>) : {};
  return (
    textField(user, ["id", "userId", "_id"]) ||
    textField(root, ["userId", "id", "_id"]) ||
    ""
  );
};

const mapRestaurantTables = (restaurantTables: RestaurantTable[]): PosTable[] =>
  restaurantTables.map((table) => ({
    id: table.id,
    name: table.name,
    status: table.isActive ? "AVAILABLE" : "INACTIVE",
  }));

const normalizePosWaiters = (staffRows: Staff[], restaurantId: string): string[] => {
  const scopedRestaurantId = restaurantId.trim().toLowerCase();
  const waiters = staffRows
    .filter((staff) => {
      const role = staff.role.trim().toUpperCase();
      const rowRestaurantId = staff.restaurantId.trim().toLowerCase();
      return role === "WAITER" && staff.isActive && rowRestaurantId === scopedRestaurantId;
    })
    .map((staff) => staff.name.trim())
    .filter((name): name is string => Boolean(name));

  return Array.from(new Set(waiters));
};

export default function POSNewBillClient() {
  const { isMobileOpen, toggleMobileSidebar, closeMobileSidebar } = useSidebar();
  const [businessId, setBusinessId] = useState("RESTAURANT");
  const [menuItems, setMenuItems] = useState<MenuItem[]>([]);
  const [customers, setCustomers] = useState<CustomerChoice[]>([]);
  const [selectedCategory, setSelectedCategory] = useState("All");
  const [orderType, setOrderType] = useState<OrderType>("DINEIN");
  const [selectedTable, setSelectedTable] = useState("");
  const [selectedWaiter, setSelectedWaiter] = useState("");
  const [selectedCustomer, setSelectedCustomer] = useState<CustomerChoice | null>(null);
  const [orderItems, setOrderItems] = useState<OrderItem[]>([]);
  const [discountPercent, setDiscountPercent] = useState(0);
  const [discountInput, setDiscountInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [customerSearch, setCustomerSearch] = useState("");
  const [isCustomerModalOpen, setIsCustomerModalOpen] = useState(false);
  const [isTableModalOpen, setIsTableModalOpen] = useState(false);
  const [isOrdersModalOpen, setIsOrdersModalOpen] = useState(false);
  const [isDiscountModalOpen, setIsDiscountModalOpen] = useState(false);
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [isItemOptionsModalOpen, setIsItemOptionsModalOpen] = useState(false);
  const [selectedMenuItem, setSelectedMenuItem] = useState<MenuItem | null>(null);
  const [selectedVariantId, setSelectedVariantId] = useState("");
  const [selectedAddonIds, setSelectedAddonIds] = useState<string[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isItemsLoading, setIsItemsLoading] = useState(false);
  const [itemsError, setItemsError] = useState("");
  const [tables, setTables] = useState<PosTable[]>([]);
  const [waiters, setWaiters] = useState<string[]>([]);
  const [isTablesLoading, setIsTablesLoading] = useState(false);
  const [tablesError, setTablesError] = useState("");
  const [isCustomersLoading, setIsCustomersLoading] = useState(false);
  const [customersError, setCustomersError] = useState("");
  const [waitersError, setWaitersError] = useState("");
  const [sessionRegisterName, setSessionRegisterName] = useState("");
  const [activeOrders, setActiveOrders] = useState<ActiveDraftOrder[]>([
    {
      id: "draft-1",
      label: "Order 1",
      orderType: "DINEIN",
      selectedTable: "",
      selectedWaiter: "",
      selectedCustomer: null,
      orderItems: [],
      discountPercent: 0,
      discountInput: "",
    },
  ]);
  const [activeOrderId, setActiveOrderId] = useState("draft-1");

  useEffect(() => {
    const loadItems = async () => {
      const session = getAuthSession();
      const id = session?.user?.restaurantId?.trim();
      if (id) setBusinessId(id);
      const regName = session?.user?.register?.trim();
      if (regName) setSessionRegisterName(regName);
      if (!session?.accessToken) return;

      setIsItemsLoading(true);
      setItemsError("");
      try {
        const rows = await listMenuItems(session.accessToken);
        setMenuItems(normalizePosMenuItems(rows as unknown[]));
      } catch (error) {
        setItemsError(error instanceof Error ? error.message : "Failed to load menu items.");
      } finally {
        setIsItemsLoading(false);
      }

      setIsTablesLoading(true);
      setTablesError("");
      try {
        const tableRows = await listTables(session.accessToken, session.user.restaurantId);
        setTables(mapRestaurantTables(tableRows));
      } catch (error) {
        setTablesError(error instanceof Error ? error.message : "Failed to load tables.");
      } finally {
        setIsTablesLoading(false);
      }

      setIsCustomersLoading(true);
      setCustomersError("");
      try {
        const customerRows = await listCustomers(session.accessToken);
        setCustomers(normalizePosCustomers(customerRows as unknown[]));
      } catch (error) {
        setCustomersError(error instanceof Error ? error.message : "Failed to load customers.");
      } finally {
        setIsCustomersLoading(false);
      }

      try {
        setWaitersError("");
        const staffRows = await listStaff(session.accessToken, session.user.restaurantId);
        setWaiters(normalizePosWaiters(staffRows, session.user.restaurantId));
      } catch (error) {
        setWaiters([]);
        setWaitersError(error instanceof Error ? error.message : "Failed to load waiters.");
      }
    };

    void loadItems();
  }, []);

  useEffect(() => {
    return () => {
      closeMobileSidebar();
    };
  }, [closeMobileSidebar]);

  const categories = useMemo(
    () => ["All", ...Array.from(new Set(menuItems.map((item) => item.category)))],
    [menuItems]
  );
  const selectedTableName = useMemo(
    () => tables.find((table) => table.id === selectedTable)?.name ?? "",
    [tables, selectedTable]
  );
  const resolvedRegisterId = useMemo(() => {
    const session = getAuthSession();
    const directRegisterId =
      session?.user?.registerId?.trim() || session?.registerId?.trim() || "";
    if (directRegisterId) return directRegisterId;

    const registerName = session?.user?.register?.trim();
    if (registerName) {
      const byName = tables.find((table) => table.name === registerName);
      if (byName) return byName.id;
    }

    if (selectedTable) return selectedTable;

    return "";
  }, [selectedTable, tables]);
  const activeOrder = useMemo(
    () => activeOrders.find((order) => order.id === activeOrderId) ?? null,
    [activeOrders, activeOrderId]
  );
  const nonDineInOrders = useMemo(
    () => activeOrders.filter((order) => order.orderType === "TAKEAWAY" || order.orderType === "DELIVERY"),
    [activeOrders]
  );

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return menuItems.filter((item) => {
      const categoryMatch = selectedCategory === "All" || item.category === selectedCategory;
      const searchMatch = !q || item.name.toLowerCase().includes(q);
      return categoryMatch && searchMatch;
    });
  }, [menuItems, selectedCategory, searchQuery]);

  const filteredCustomers = useMemo(() => {
    const q = customerSearch.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter((c) => `${c.name} ${c.mobileNumber}`.toLowerCase().includes(q));
  }, [customerSearch, customers]);
  const occupiedDineInTableIds = useMemo(
    () =>
      new Set(
        activeOrders
          .filter(
            (order) =>
              order.orderType === "DINEIN" &&
              order.selectedTable &&
              order.orderItems.length > 0
          )
          .map((order) => order.selectedTable)
      ),
    [activeOrders]
  );

  const subtotal = useMemo(() => orderItems.reduce((sum, item) => sum + item.price * item.quantity, 0), [orderItems]);
  const discountAmount = useMemo(() => (subtotal * discountPercent) / 100, [subtotal, discountPercent]);
  const taxable = Math.max(subtotal - discountAmount, 0);
  const vatAmount = taxable * (VAT_PERCENT / 100);
  const serviceChargeAmount = subtotal * (SERVICE_CHARGE_PERCENT / 100);
  const total = taxable + vatAmount + serviceChargeAmount;

  const getSelectedVariant = (item: MenuItem, variantId?: string) => {
    const variants = item.variants ?? [];
    if (!variants.length) return null;
    if (variantId) {
      const byId = variants.find((variant) => variant.id === variantId);
      if (byId) return byId;
    }
    return variants.find((variant) => variant.isDefault) ?? variants[0];
  };

  const getSignature = (menuItemId: string, variantId: string, addonIds: string[]) =>
    `${menuItemId}::${variantId}::${addonIds.sort().join(",")}`;

  const addToOrder = (item: MenuItem, variant: MenuItemVariant | null, addons: MenuItemAddon[]) =>
    setOrderItems((prev) => {
      const variantId = variant?.id || "";
      const sortedAddonIds = addons.map((addon) => addon.id).sort();
      const signature = getSignature(item.id, variantId, sortedAddonIds);
      const existing = prev.find((row) => getSignature(row.menuItemId, row.variantId || "", (row.addons ?? []).map((addon) => addon.id)) === signature);
      const unitPrice = (variant?.price ?? item.price) + addons.reduce((sum, addon) => sum + addon.price, 0);
      return existing
        ? prev.map((row) => (row.lineId === existing.lineId ? { ...row, quantity: row.quantity + 1 } : row))
        : [
            ...prev,
            {
              ...item,
              lineId: `${signature}::${Date.now()}`,
              menuItemId: item.id,
              variantId: variant?.id,
              variantName: variant?.name,
              addons,
              price: unitPrice,
              quantity: 1,
            },
          ];
    });

  const handleMenuItemClick = (item: MenuItem) => {
    const variants = item.variants ?? [];
    const addons = item.addons ?? [];
    const defaultVariant = variants.find((variant) => variant.isDefault);
    const hasVariantSelection = variants.length > 1 || (variants.length === 1 && !defaultVariant);
    const hasAddonSelection = addons.length > 0;

    if (!hasVariantSelection && !hasAddonSelection) {
      addToOrder(item, defaultVariant ?? variants[0] ?? null, []);
      return;
    }

    setSelectedMenuItem(item);
    setSelectedVariantId((defaultVariant ?? variants[0])?.id || "");
    setSelectedAddonIds([]);
    setIsItemOptionsModalOpen(true);
  };

  const toggleAddonSelection = (addonId: string) => {
    setSelectedAddonIds((prev) =>
      prev.includes(addonId) ? prev.filter((id) => id !== addonId) : [...prev, addonId]
    );
  };

  const confirmItemOptions = () => {
    if (!selectedMenuItem) return;
    const chosenVariant = getSelectedVariant(selectedMenuItem, selectedVariantId);
    const chosenAddons = (selectedMenuItem.addons ?? []).filter((addon) => selectedAddonIds.includes(addon.id));
    addToOrder(selectedMenuItem, chosenVariant, chosenAddons);
    closeItemOptionsModal();
  };

  const closeItemOptionsModal = () => {
    setIsItemOptionsModalOpen(false);
    setSelectedMenuItem(null);
    setSelectedVariantId("");
    setSelectedAddonIds([]);
  };

  const updateQty = (lineId: string, delta: number) =>
    setOrderItems((prev) =>
      prev
        .map((row) => (row.lineId === lineId ? { ...row, quantity: Math.max(0, row.quantity + delta) } : row))
        .filter((row) => row.quantity > 0)
    );

  const clearOrder = () => {
    setOrderItems([]);
    setDiscountPercent(0);
    setDiscountInput("");
    setSelectedCustomer(null);
  };

  const createFreshDraft = (label: string): ActiveDraftOrder => ({
    id: `draft-${Date.now()}`,
    label,
    orderType: "DINEIN",
    selectedTable: "",
    selectedWaiter: "",
    selectedCustomer: null,
    orderItems: [],
    discountPercent: 0,
    discountInput: "",
  });

  const saveCurrentAsDraftAndClear = () => {
    if (orderItems.length === 0) {
      toast.error("Add items before submitting draft.");
      return;
    }
    if (orderType === "DINEIN" && !selectedTable) {
      toast.error("Select a table before submitting dine-in draft.");
      return;
    }

    const label =
      orderType === "DINEIN" && selectedTableName
        ? `Table ${selectedTableName}`
        : `Order ${activeOrders.length}`;

    setActiveOrders((prev) =>
      prev.map((order) =>
        order.id === activeOrderId
          ? {
              ...order,
              label,
              orderType,
              selectedTable,
              selectedWaiter,
              selectedCustomer,
              orderItems,
              discountPercent,
              discountInput,
            }
          : order
      )
    );

    const freshDraft = createFreshDraft(`Order ${activeOrders.length + 1}`);
    setActiveOrders((prev) => [...prev, freshDraft]);
    loadDraftOrder(freshDraft);
    setActiveOrderId(freshDraft.id);
    toast.success("Draft submitted. POS is ready for next order.");
  };

  useEffect(() => {
    setActiveOrders((prev) =>
      prev.map((order) =>
        order.id === activeOrderId
          ? {
              ...order,
              orderType,
              selectedTable,
              selectedWaiter,
              selectedCustomer,
              orderItems,
              discountPercent,
              discountInput,
            }
          : order
      )
    );
  }, [
    activeOrderId,
    orderType,
    selectedTable,
    selectedWaiter,
    selectedCustomer,
    orderItems,
    discountPercent,
    discountInput,
  ]);

  const loadDraftOrder = (draft: ActiveDraftOrder) => {
    setOrderType(draft.orderType);
    setSelectedTable(draft.selectedTable);
    setSelectedWaiter(draft.selectedWaiter);
    setSelectedCustomer(draft.selectedCustomer);
    setOrderItems(draft.orderItems);
    setDiscountPercent(draft.discountPercent);
    setDiscountInput(draft.discountInput);
  };

  const switchDraftOrder = (draftId: string) => {
    const target = activeOrders.find((order) => order.id === draftId);
    if (!target) return;
    loadDraftOrder(target);
    setActiveOrderId(target.id);
  };

  const applyDiscount = () => {
    const parsed = Number(discountInput);
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > 100) {
      toast.error("Enter a valid discount between 0 and 100.");
      return;
    }
    setDiscountPercent(parsed);
    setIsDiscountModalOpen(false);
  };

  const buildSalePayload = (method: PaymentMethod) => {
    const paymentStatus = method === "CREDIT" ? "PENDING" : "PAID";
    const paymentMethodForApi = PAYMENT_METHOD_TO_API[method];
    const actorId = getSessionUserId();
    const lineItems = orderItems.map((item) => {
      const lineGross = item.price * item.quantity;
      return {
        id: item.menuItemId,
        name: item.name,
        variantId: item.variantId || "",
        variantName: item.variantName || "",
        price: item.price,
        quantity: item.quantity,
        discount: 0,
        netAmount: lineGross,
        returnedAmount: 0,
        addons: (item.addons ?? []).map((addon) => ({
          id: addon.id,
          name: addon.name,
          price: addon.price,
          quantity: 1,
        })),
      };
    });

    const payload: Record<string, unknown> = {
      items: lineItems,
      billTotal: subtotal,
      billDiscount: {
        type: "AMOUNT",
        value: discountAmount,
      },
      vatAmount,
      serviceChargePercent: SERVICE_CHARGE_PERCENT,
      extraCharges: [
        {
          reason: "Service Charge",
          amount: serviceChargeAmount,
        },
      ],
      totalAmount: total,
      saleType: ORDER_TYPE_TO_API[orderType],
      returnedAmount: 0,
      remarks: selectedTableName ? `Table: ${selectedTableName}` : "",
      payments: [
        {
          method: paymentMethodForApi,
          amount: total,
        },
      ],
      paymentStatus,
      loyaltyPointsUsed: 0,
    };

    if (actorId) {
      payload.placedByUserId = actorId;
      payload.receivedByUserId = actorId;
    }

    if (resolvedRegisterId) {
      payload.registerId = resolvedRegisterId;
    }

    if (selectedCustomer) {
      payload.customer = {
        id: selectedCustomer.id,
        name: selectedCustomer.name,
        mobileNumber: selectedCustomer.mobileNumber,
      };
    }

    return payload;
  };

  const pay = async (method: PaymentMethod) => {
    if (orderItems.length === 0) return;
    if (orderType === "DINEIN" && !selectedTable) {
      toast.error("Select a table for dine-in orders.");
      return;
    }
    if (!resolvedRegisterId) {
      toast.error("Cashier must select a register before creating orders.");
      return;
    }

    setIsSubmitting(true);
    try {
      const session = getAuthSession();
      if (!session?.accessToken) {
        throw new Error("Session expired. Please sign in again.");
      }

      // Always bind the active register for this cashier before creating the order.
      // Some backends rotate token/session at this step, so use returned auth if present.
      const selectRegisterResponse = await selectRegister(session.accessToken, resolvedRegisterId);
      let orderAccessToken = session.accessToken;
      try {
        const parsed = parseAuthSession(selectRegisterResponse);
        orderAccessToken = parsed.accessToken;
        saveAuthSession({
          ...parsed,
          registerId: resolvedRegisterId,
          requiresRegisterSelection: false,
          user: {
            ...parsed.user,
            registerId: resolvedRegisterId,
            register:
              parsed.user.register ||
              tables.find((table) => table.id === resolvedRegisterId)?.name ||
              resolvedRegisterId,
          },
        });
      } catch {
        saveAuthSession({
          ...session,
          registerId: resolvedRegisterId,
          requiresRegisterSelection: false,
          user: {
            ...session.user,
            registerId: resolvedRegisterId,
            register:
              session.user.register ||
              tables.find((table) => table.id === resolvedRegisterId)?.name ||
              resolvedRegisterId,
          },
        });
      }

      const payload = buildSalePayload(method);
      await createSaleOrder(orderAccessToken, payload);
      toast.success(`Order placed via ${method.replace("_", " ")}.`);
      const updatedSession = getAuthSession();
      if (updatedSession?.user?.register) setSessionRegisterName(updatedSession.user.register);
      const remainingDrafts = activeOrders.filter((order) => order.id !== activeOrderId);
      if (remainingDrafts.length > 0) {
        const nextDraft = remainingDrafts[0];
        setActiveOrders(remainingDrafts);
        loadDraftOrder(nextDraft);
        setActiveOrderId(nextDraft.id);
      } else {
        const freshDraft = createFreshDraft("Order 1");
        setActiveOrders([freshDraft]);
        loadDraftOrder(freshDraft);
        setActiveOrderId(freshDraft.id);
      }
      setIsPaymentModalOpen(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to create bill.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const selectedVariant = selectedMenuItem ? getSelectedVariant(selectedMenuItem, selectedVariantId) : null;
  const selectedAddons = selectedMenuItem
    ? (selectedMenuItem.addons ?? []).filter((addon) => selectedAddonIds.includes(addon.id))
    : [];
  const baseItemPrice = selectedVariant?.price ?? selectedMenuItem?.price ?? 0;
  const selectedAddonsTotal = selectedAddons.reduce((sum, addon) => sum + addon.price, 0);
  const customizedItemPrice = baseItemPrice + selectedAddonsTotal;

  return (
    <div className="min-h-screen bg-gray-50 text-gray-900 dark:bg-gray-950 dark:text-gray-100">
      <AppSidebar overlayOnly />
      {isMobileOpen ? (
        <div className="fixed inset-0 z-40 bg-gray-900/50" onClick={toggleMobileSidebar} />
      ) : null}
      <div className="w-full px-2 py-3 md:px-3 md:py-4">
        <div className="mb-3 flex flex-col gap-2 rounded-xl border border-gray-200 bg-white p-3 dark:border-gray-800 dark:bg-gray-900 md:flex-row md:items-center md:justify-between">
          <div className="flex flex-col gap-0.5">
            <p className="text-lg font-semibold tracking-wide">{businessId}</p>
            {sessionRegisterName ? (
              <p className="text-xs font-medium text-success-600 dark:text-success-400">
                Register: {sessionRegisterName}
              </p>
            ) : (
              <p className="text-xs font-medium text-warning-500 dark:text-warning-400">
                No register selected — visit Cashier Dashboard to pick a terminal
              </p>
            )}
          </div>
          <div className="flex flex-col items-stretch gap-2 md:flex-row md:items-center">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-4 md:w-[720px]">
              <Button type="button" variant="outline" onClick={toggleMobileSidebar} className="h-10 justify-center">
                Menu
              </Button>
              <select
                value={orderType}
                onChange={(e) => setOrderType(e.target.value as OrderType)}
                className="h-10 rounded-lg border border-gray-300 bg-white px-3 text-sm text-gray-800 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200"
              >
                {Object.entries(orderTypeLabel).map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => setIsTableModalOpen(true)}
                className="h-10 rounded-lg border border-gray-300 bg-white px-3 text-left text-sm text-gray-800 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200"
              >
                {selectedTableName || "Table"}
              </button>
              <select
                value={selectedWaiter}
                onChange={(e) => setSelectedWaiter(e.target.value)}
                className="h-10 rounded-lg border border-gray-300 bg-white px-3 text-sm text-gray-800 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200"
              >
                <option value="">Waiter</option>
                {waiters.map((waiter) => (
                  <option key={waiter} value={waiter}>
                    {waiter}
                  </option>
                ))}
              </select>
            </div>
            {waitersError ? (
              <p className="text-xs text-error-500 dark:text-error-400">{waitersError}</p>
            ) : null}
            <div className="flex items-center gap-2 md:pl-2">
              <button
                type="button"
                onClick={() => setIsTableModalOpen(true)}
                className="inline-flex items-center gap-1 rounded-lg border border-gray-300 bg-white px-3 py-2 text-xs text-gray-700 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200"
              >
                Tables
              </button>
              <button
                type="button"
                onClick={() => setIsCustomerModalOpen(true)}
                className="inline-flex items-center gap-1 rounded-lg border border-gray-300 bg-white px-3 py-2 text-xs text-gray-700 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200"
              >
                Customers
              </button>
              <button
                type="button"
                onClick={() => setIsOrdersModalOpen(true)}
                className="inline-flex items-center gap-1 rounded-lg border border-gray-300 bg-white px-3 py-2 text-xs text-gray-700 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200"
              >
                Orders
              </button>
            </div>
          </div>
        </div>

        <div className="grid gap-2 lg:grid-cols-[200px_1fr_380px]">
          <aside className="rounded-xl border border-gray-200 bg-white p-3 dark:border-gray-800 dark:bg-gray-900">
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">Categories</p>
            <div className="grid grid-cols-1 gap-2">
              {categories.map((category) => {
                const active = selectedCategory === category;
                return (
                  <button
                    key={category}
                    type="button"
                    onClick={() => setSelectedCategory(category)}
                    className={`rounded-lg px-3 py-2.5 text-left text-xs font-medium ${
                      active
                        ? "bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-300"
                        : "bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300"
                    }`}
                    title={category}
                  >
                    {category}
                  </button>
                );
              })}
            </div>
          </aside>

          <section className="rounded-xl border border-gray-200 bg-white p-3 dark:border-gray-800 dark:bg-gray-900">
            <div className="mb-3 flex items-center gap-2">
              <Input
                id="pos-search"
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search menu items..."
                className="h-10! border-gray-300 bg-white text-gray-800 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200"
              />
            </div>
            {itemsError ? (
              <div className="mb-3 rounded-lg border border-error-200 bg-error-50 px-3 py-2 text-xs text-error-600 dark:border-error-500/30 dark:bg-error-500/10 dark:text-error-400">
                {itemsError}
              </div>
            ) : null}
            <div className="grid max-h-[calc(100vh-220px)] grid-cols-2 gap-2 overflow-y-auto md:grid-cols-4 xl:grid-cols-6">
              {isItemsLoading ? (
                <div className="col-span-full rounded-lg border border-dashed border-gray-300 p-5 text-center text-sm text-gray-500 dark:border-gray-700">
                  Loading menu items...
                </div>
              ) : null}
              {!isItemsLoading && filteredItems.length === 0 ? (
                <div className="col-span-full rounded-lg border border-dashed border-gray-300 p-5 text-center text-sm text-gray-500 dark:border-gray-700">
                  No menu items found.
                </div>
              ) : null}
              {filteredItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleMenuItemClick(item)}
                  className="rounded-xl border border-gray-200 bg-gray-50 p-3 text-left transition hover:border-brand-300 hover:bg-brand-50/40 dark:border-gray-700 dark:bg-gray-800 dark:hover:border-brand-500/40 dark:hover:bg-brand-500/10"
                >
                  <div className="mb-2 h-10 w-full rounded-md bg-gray-200 dark:bg-white/10" />
                  <p className="line-clamp-2 text-sm font-medium">{item.name}</p>
                  <p className="text-xs text-gray-500 dark:text-gray-400">{item.category}</p>
                  <p className="mt-1 text-base font-semibold text-brand-600 dark:text-brand-400">₹{item.price.toFixed(0)}</p>
                  {(item.variants?.length || item.addons?.length) ? (
                    <p className="mt-1 text-[11px] text-brand-600 dark:text-brand-400">
                      Customize
                    </p>
                  ) : null}
                </button>
              ))}
            </div>
          </section>

          <section className="rounded-xl border border-gray-200 bg-white p-3 dark:border-gray-800 dark:bg-gray-900">
            <div className="mb-2 flex items-center justify-between">
              <h2 className="text-base font-semibold">Current Order {activeOrder ? `- ${activeOrder.label}` : ""}</h2>
              <span className="rounded-full bg-brand-500/15 px-2 py-1 text-xs text-brand-500">{orderItems.length} items</span>
            </div>

            <div className="max-h-[calc(100vh-390px)] space-y-2 overflow-y-auto">
              {orderItems.length === 0 ? (
                <div className="rounded-lg border border-dashed border-gray-300 p-5 text-center text-sm text-gray-500 dark:border-gray-700">
                  No items in order
                </div>
              ) : (
                orderItems.map((item) => (
                  <div key={item.lineId} className="rounded-lg border border-gray-200 bg-gray-50 p-2.5 dark:border-gray-700 dark:bg-gray-800">
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate text-sm font-medium">{item.name}</p>
                      <button type="button" className="text-xs text-error-500" onClick={() => updateQty(item.lineId, -999)}>
                        Remove
                      </button>
                    </div>
                    {item.variantName || (item.addons?.length ?? 0) > 0 ? (
                      <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                        {item.variantName ? item.variantName : "Default"}
                        {(item.addons?.length ?? 0) > 0
                          ? ` | + ${item.addons?.map((addon) => addon.name).join(", ")}`
                          : ""}
                      </p>
                    ) : null}
                    <div className="mt-2 flex items-center justify-between">
                      <div className="inline-flex items-center gap-1 rounded-md border border-gray-300 px-1 py-0.5 dark:border-gray-700">
                        <button type="button" onClick={() => updateQty(item.lineId, -1)} className="px-2 text-sm">
                          -
                        </button>
                        <span className="w-6 text-center text-sm">{item.quantity}</span>
                        <button type="button" onClick={() => updateQty(item.lineId, 1)} className="px-2 text-sm">
                          +
                        </button>
                      </div>
                      <p className="text-sm font-semibold">₹{(item.price * item.quantity).toFixed(2)}</p>
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="mt-3 rounded-lg border border-gray-200 bg-gray-50 p-3 text-sm dark:border-gray-700 dark:bg-gray-800">
              <div className="mb-1 flex justify-between">
                <span className="text-gray-500 dark:text-gray-400">Subtotal</span>
                <span>₹{subtotal.toFixed(2)}</span>
              </div>
              <div className="mb-1 flex justify-between text-error-500">
                <span>Discount ({discountPercent}%)</span>
                <span>-₹{discountAmount.toFixed(2)}</span>
              </div>
              <div className="mb-1 flex justify-between">
                <span className="text-gray-500 dark:text-gray-400">VAT (5%)</span>
                <span>₹{vatAmount.toFixed(2)}</span>
              </div>
              <div className="mt-2 flex justify-between border-t border-gray-200 pt-2 text-lg font-bold dark:border-gray-700">
                <span>Total</span>
                <span className="text-brand-600 dark:text-brand-400">₹{total.toFixed(2)}</span>
              </div>
            </div>

            <div className="mt-3 grid grid-cols-3 gap-2">
              <Button size="sm" variant="outline" className="border-gray-300 bg-white text-gray-700 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300" onClick={() => setIsDiscountModalOpen(true)}>
                % Discount
              </Button>
              <Button size="sm" variant="outline" className="border-gray-300 bg-white text-gray-700 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300" disabled>
                KOT
              </Button>
              <Button size="sm" variant="outline" className="border-gray-300 bg-white text-gray-700 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300" disabled>
                Print
              </Button>
            </div>

            {!resolvedRegisterId && orderType !== "DINEIN" ? (
              <div className="mt-2 rounded-lg border border-warning-300 bg-warning-50 px-3 py-2 text-xs text-warning-700 dark:border-warning-500/40 dark:bg-warning-500/10 dark:text-warning-400">
                No register assigned. Select a terminal from the Cashier Dashboard before placing {orderType === "TAKEAWAY" ? "take-away" : "delivery"} orders.
              </div>
            ) : null}
            <div className="mt-2 grid grid-cols-3 gap-2">
              <Button variant="outline" onClick={saveCurrentAsDraftAndClear} disabled={orderItems.length === 0 || isSubmitting}>
                Submit
              </Button>
              <Button variant="outline" className="border-error-500/40 bg-error-500/10 text-error-500" onClick={clearOrder} disabled={orderItems.length === 0 || isSubmitting}>
                Clear Order
              </Button>
              <Button className="bg-brand-500 text-white hover:bg-brand-600" onClick={() => setIsPaymentModalOpen(true)} disabled={orderItems.length === 0 || isSubmitting || total <= 0 || (!resolvedRegisterId && orderType !== "DINEIN")}>
                Pay ₹{total.toFixed(2)}
              </Button>
            </div>
          </section>
        </div>
      </div>

      <Modal isOpen={isCustomerModalOpen} onClose={() => setIsCustomerModalOpen(false)} className="mx-4 max-w-2xl p-5 dark:bg-gray-900">
        <h3 className="text-lg font-semibold text-gray-800 dark:text-gray-100">Customers</h3>
        {customersError ? (
          <div className="mt-3 rounded-lg border border-error-200 bg-error-50 px-3 py-2 text-xs text-error-600 dark:border-error-500/30 dark:bg-error-500/10 dark:text-error-400">
            {customersError}
          </div>
        ) : null}
        <div className="mt-3 flex gap-2">
          <Input
            id="customer-search"
            type="text"
            value={customerSearch}
            onChange={(e) => setCustomerSearch(e.target.value)}
            placeholder="Search by name or phone..."
            className="h-10! border-gray-300 bg-white text-gray-800 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200"
          />
          <Button size="sm" disabled>
            Add
          </Button>
        </div>
        <div className="mt-4 max-h-[420px] space-y-2 overflow-y-auto">
          {isCustomersLoading ? (
            <div className="rounded-lg border border-dashed border-gray-300 p-4 text-center text-sm text-gray-500 dark:border-gray-700">
              Loading customers...
            </div>
          ) : null}
          {!isCustomersLoading && filteredCustomers.length === 0 ? (
            <div className="rounded-lg border border-dashed border-gray-300 p-4 text-center text-sm text-gray-500 dark:border-gray-700">
              No customers found.
            </div>
          ) : null}
          {filteredCustomers.map((customer) => (
            <button
              key={customer.id}
              type="button"
              className="w-full rounded-lg border border-gray-200 bg-gray-50 px-3 py-2.5 text-left hover:border-brand-300 dark:border-gray-700 dark:bg-gray-800 dark:hover:border-brand-500/40"
              onClick={() => {
                setSelectedCustomer(customer);
                setIsCustomerModalOpen(false);
              }}
            >
              <p className="text-sm font-medium text-gray-800 dark:text-gray-100">{customer.name}</p>
              <p className="text-xs text-gray-500 dark:text-gray-400">{customer.mobileNumber || "No mobile"}</p>
            </button>
          ))}
        </div>
      </Modal>

      <Modal isOpen={isTableModalOpen} onClose={() => setIsTableModalOpen(false)} className="mx-4 max-w-2xl p-5 dark:bg-gray-900">
        <h3 className="text-lg font-semibold text-gray-800 dark:text-gray-100">Restaurant Tables</h3>
        {tablesError ? (
          <div className="mt-3 rounded-lg border border-error-200 bg-error-50 px-3 py-2 text-xs text-error-600 dark:border-error-500/30 dark:bg-error-500/10 dark:text-error-400">
            {tablesError}
          </div>
        ) : null}
        <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-3">
          {isTablesLoading ? (
            <div className="col-span-full rounded-lg border border-dashed border-gray-300 p-4 text-center text-sm text-gray-500 dark:border-gray-700">
              Loading tables...
            </div>
          ) : null}
          {!isTablesLoading && tables.length === 0 ? (
            <div className="col-span-full rounded-lg border border-dashed border-gray-300 p-4 text-center text-sm text-gray-500 dark:border-gray-700">
              No tables available.
            </div>
          ) : null}
          {tables.map((table) => {
            const computedStatus: TableStatus =
              table.status === "INACTIVE"
                ? "INACTIVE"
                : occupiedDineInTableIds.has(table.id)
                ? "OCCUPIED"
                : "AVAILABLE";
            return (
              <button
                key={table.id}
                type="button"
                className={`rounded-xl border p-3 text-left ${tableStatusClass[computedStatus]} ${
                  selectedTable === table.id ? "ring-2 ring-brand-400/70" : ""
                }`}
                disabled={computedStatus === "INACTIVE"}
                onClick={() => {
                  const existingDraft = activeOrders.find(
                    (order) =>
                      order.orderType === "DINEIN" &&
                      order.selectedTable === table.id &&
                      order.orderItems.length > 0
                  );
                  if (existingDraft) {
                    switchDraftOrder(existingDraft.id);
                    toast.success(`Resumed ${existingDraft.label}.`);
                  } else {
                    setSelectedTable(table.id);
                  }
                  setIsTableModalOpen(false);
                }}
              >
                <p className="font-semibold">{table.name}</p>
                <p className="mt-2 text-xs">{computedStatus}</p>
              </button>
            );
          })}
        </div>
      </Modal>

      <Modal isOpen={isOrdersModalOpen} onClose={() => setIsOrdersModalOpen(false)} className="mx-4 max-w-2xl p-5 dark:bg-gray-900">
        <h3 className="text-lg font-semibold text-gray-800 dark:text-gray-100">Delivery & Take-Away Orders</h3>
        <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
          Dine-in orders are managed from Tables. Select an order below to resume.
        </p>
        <div className="mt-4 max-h-[420px] space-y-2 overflow-y-auto">
          {nonDineInOrders.length === 0 ? (
            <div className="rounded-lg border border-dashed border-gray-300 p-4 text-center text-sm text-gray-500 dark:border-gray-700">
              No active delivery or take-away orders.
            </div>
          ) : (
            nonDineInOrders.map((draft) => (
              <button
                key={draft.id}
                type="button"
                onClick={() => {
                  switchDraftOrder(draft.id);
                  setIsOrdersModalOpen(false);
                }}
                className={`w-full rounded-lg border px-3 py-2.5 text-left ${
                  draft.id === activeOrderId
                    ? "border-brand-400 bg-brand-50 dark:border-brand-500 dark:bg-brand-500/15"
                    : "border-gray-200 bg-gray-50 hover:border-brand-300 dark:border-gray-700 dark:bg-gray-800 dark:hover:border-brand-500/40"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-medium text-gray-800 dark:text-gray-100">{draft.label}</p>
                  <span className="text-xs text-gray-500 dark:text-gray-400">{draft.orderItems.length} items</span>
                </div>
                <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                  {draft.orderType === "DINEIN"
                    ? `Table: ${tables.find((table) => table.id === draft.selectedTable)?.name || "Not selected"}`
                    : draft.orderType}
                  {draft.selectedCustomer ? ` | Customer: ${draft.selectedCustomer.name}` : ""}
                </p>
              </button>
            ))
          )}
        </div>
      </Modal>

      <Modal isOpen={isDiscountModalOpen} onClose={() => setIsDiscountModalOpen(false)} className="mx-4 max-w-lg p-5 dark:bg-gray-900">
        <h3 className="text-lg font-semibold text-gray-800 dark:text-gray-100">Apply Discount</h3>
        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">Apply percentage discount to current order.</p>
        <div className="mt-3 space-y-2">
          <label htmlFor="discount-input" className="text-xs text-gray-500 dark:text-gray-400">
            Discount Percentage
          </label>
          <Input
            id="discount-input"
            type="number"
            value={discountInput}
            onChange={(e) => setDiscountInput(e.target.value)}
            placeholder="Enter %"
            className="h-10! border-gray-300 bg-white text-gray-800 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200"
          />
          <div className="flex flex-wrap gap-2">
            {[5, 10, 15, 20, 25].map((pct) => (
              <button key={pct} type="button" className="rounded-md border border-gray-300 bg-white px-3 py-1 text-xs text-gray-700 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300" onClick={() => setDiscountInput(String(pct))}>
                {pct}%
              </button>
            ))}
          </div>
          <div className="rounded-lg border border-gray-200 bg-gray-50 p-3 text-sm dark:border-gray-700 dark:bg-gray-800">
            <div className="flex justify-between">
              <span className="text-gray-500 dark:text-gray-400">Subtotal</span>
              <span>₹{subtotal.toFixed(2)}</span>
            </div>
            <div className="flex justify-between text-error-500">
              <span>Discount</span>
              <span>-₹{discountAmount.toFixed(2)}</span>
            </div>
            <div className="mt-2 flex justify-between text-base font-bold text-brand-600 dark:text-brand-400">
              <span>New Total</span>
              <span>₹{total.toFixed(2)}</span>
            </div>
          </div>
          <div className="mt-2 flex justify-end gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setIsDiscountModalOpen(false)}>
              Cancel
            </Button>
            <Button type="button" size="sm" onClick={applyDiscount}>
              Apply Discount
            </Button>
          </div>
        </div>
      </Modal>

      <Modal
        isOpen={isItemOptionsModalOpen}
        onClose={closeItemOptionsModal}
        className="mx-4 max-w-3xl p-5 dark:bg-gray-900"
      >
        <h3 className="text-lg font-semibold text-gray-800 dark:text-gray-100">
          Customize {selectedMenuItem?.name ?? "item"}
        </h3>
        <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">Choose variant and add-ons in this single popup.</p>
        <div className="mt-4 space-y-5">
          {(selectedMenuItem?.variants?.length ?? 0) > 0 ? (
            <div>
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
                Variant
              </p>
              <div className="grid max-h-48 grid-cols-2 gap-2 overflow-y-auto pr-1 sm:grid-cols-3 lg:grid-cols-4">
                {(selectedMenuItem?.variants ?? []).map((variant) => (
                  <button
                    key={variant.id}
                    type="button"
                    onClick={() => setSelectedVariantId(variant.id)}
                    className={`flex h-12 w-full items-center rounded-xl border px-3 text-left text-sm transition ${
                      selectedVariantId === variant.id
                        ? "border-brand-400 bg-brand-50 text-brand-700 ring-2 ring-brand-300/60 dark:border-brand-500 dark:bg-brand-500/15 dark:text-brand-300"
                        : "border-gray-300 bg-white text-gray-700 hover:border-brand-300 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300 dark:hover:border-brand-500/40"
                    }`}
                  >
                    <span className="line-clamp-1 font-medium">{variant.name}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          {(selectedMenuItem?.addons?.length ?? 0) > 0 ? (
            <div>
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
                Add-ons
              </p>
              <div className="grid max-h-48 grid-cols-2 gap-2 overflow-y-auto pr-1 sm:grid-cols-3 lg:grid-cols-4">
                {(selectedMenuItem?.addons ?? []).map((addon) => {
                  const checked = selectedAddonIds.includes(addon.id);
                  return (
                    <button
                      key={addon.id}
                      type="button"
                      onClick={() => toggleAddonSelection(addon.id)}
                      className={`flex h-12 w-full items-center rounded-xl border px-3 text-left text-sm transition ${
                        checked
                          ? "border-brand-400 bg-brand-50 text-brand-700 ring-2 ring-brand-300/60 dark:border-brand-500 dark:bg-brand-500/15 dark:text-brand-300"
                          : "border-gray-300 bg-white text-gray-700 hover:border-brand-300 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300 dark:hover:border-brand-500/40"
                      }`}
                    >
                      <span className="line-clamp-1 font-medium">{addon.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}

          <div className="rounded-lg border border-gray-200 bg-gray-50 p-3 text-sm dark:border-gray-700 dark:bg-gray-800">
            <div className="flex justify-between">
              <span className="text-gray-500 dark:text-gray-400">Base Price</span>
              <span>₹{baseItemPrice.toFixed(2)}</span>
            </div>
            <div className="mt-1 flex justify-between">
              <span className="text-gray-500 dark:text-gray-400">Add-ons</span>
              <span>₹{selectedAddonsTotal.toFixed(2)}</span>
            </div>
            <div className="mt-2 flex justify-between border-t border-gray-200 pt-2 text-base font-semibold dark:border-gray-700">
              <span>Item Total</span>
              <span className="text-brand-600 dark:text-brand-400">₹{customizedItemPrice.toFixed(2)}</span>
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <Button type="button" size="sm" variant="outline" onClick={closeItemOptionsModal}>
              Cancel
            </Button>
            <Button type="button" size="sm" onClick={confirmItemOptions}>
              Add to Order
            </Button>
          </div>
        </div>
      </Modal>

      <Modal isOpen={isPaymentModalOpen} onClose={() => setIsPaymentModalOpen(false)} className="mx-4 max-w-md p-5 dark:bg-gray-900">
        <h3 className="text-lg font-semibold text-gray-800 dark:text-gray-100">Complete Payment</h3>
        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">Select payment method for this order.</p>
        <div className="mt-4 grid grid-cols-2 gap-2">
          {(["CASH", "CARD", "BANK_TRANSFER", "CREDIT"] as PaymentMethod[]).map((method) => (
            <Button key={method} variant="outline" onClick={() => pay(method)} disabled={isSubmitting}>
              {isSubmitting ? "Saving..." : method.replace("_", " ")}
            </Button>
          ))}
        </div>
      </Modal>
    </div>
  );
}
