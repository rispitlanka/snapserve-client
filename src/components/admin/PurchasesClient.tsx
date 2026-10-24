'use client';

import {
  AdminTableFrame,
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableRow,
} from '@/components/admin/AdminTable';
import PurchaseInvoiceUI, {
  type PurchaseInvoiceSubmitPayload,
} from '@/components/admin/PurchaseInvoiceUI';
import AppLoader from '@/components/common/AppLoader';
import ClientTablePagination from '@/components/common/ClientTablePagination';
import Label from '@/components/form/Label';
import Input from '@/components/form/input/InputField';
import Button from '@/components/ui/button/Button';
import type { Register, Supplier } from '@/lib/auth';
import {
  ROLE_DASHBOARD_ROUTE,
  getAuthSession,
  listSuppliers,
} from '@/lib/auth';
import {
  formatDateForDisplay,
  formatDateTimeForDisplay,
  formatMoney,
  formatMoneyOrDash,
  formatPaymentMethodCode,
  humanizeCodeLabel,
} from '@/lib/format';
import type {
  InventoryBrand,
  InventoryCategory,
  InventoryItem,
  InventorySubCategory,
} from '@/lib/inventory';
import {
  createInventoryItem,
  listInventoryBrands,
  listInventoryCategories,
  listInventoryItems,
  listInventorySubCategories,
} from '@/lib/inventory';
import { useClientPagedSlice } from '@/lib/pagination/clientPaging';
import {
  PURCHASE_DRAFT_MAX_AGE_HOURS,
  canSettlePurchaseCredit,
  createPurchaseDraft,
  deletePurchaseDraft,
  formatPurchaseDraftRemainingLabel,
  getPurchaseDraftById,
  getPurchaseDraftRemainingMs,
  getPurchaseOutstandingAmount,
  isCreditPurchasePayment,
  isPurchaseDraftExpired,
  listPurchaseDrafts,
  listPurchases,
  listPurchasesEligibleForCreditSettlement,
  isPurchaseEligibleForCreditSettlement,
  postPurchaseDraft,
  settlePurchaseCredit,
  updatePurchaseDraft,
  type Purchase,
  type PurchaseDraft,
} from '@/lib/purchases';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import toast from 'react-hot-toast';

export type PurchasesSection = 'summary' | 'invoice' | 'settlement';

const titles: Record<PurchasesSection, string> = {
  summary: 'Purchases summary',
  invoice: 'New Purchases Invoice',
  settlement: 'Credit settlement',
};

const PAYMENT_METHODS = ['CASH', 'CREDIT', 'CARD', 'BANK_TRANSFER'] as const;

const invoiceSelectClass =
  'h-11 w-full rounded-lg border border-gray-300 bg-transparent px-4 py-2.5 text-sm text-gray-800 shadow-theme-xs focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90';

/** Matches inventory / staff header sort controls */
const summaryHeaderSortClass =
  'h-10 min-w-48 rounded-lg border border-gray-300 bg-transparent px-3 py-2 text-sm text-gray-800 shadow-theme-xs focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90';

const invoiceFieldWrap = 'flex flex-col gap-1.5';

function getField(
  record: Record<string, unknown>,
  keys: string[],
  fallback = '—',
): string {
  for (const key of keys) {
    const v = record[key];
    if (v == null) continue;
    if (
      typeof v === 'string' ||
      typeof v === 'number' ||
      typeof v === 'boolean'
    ) {
      return String(v);
    }
  }
  return fallback;
}

function extractPostedPurchaseId(response: unknown): string {
  if (!response || typeof response !== 'object' || Array.isArray(response))
    return '';

  const root = response as Record<string, unknown>;
  const direct = getField(root, ['id', 'purchaseId', 'purchase_id'], '').trim();
  if (direct && direct !== '—') return direct;

  const wrapped = root.data;
  if (wrapped && typeof wrapped === 'object' && !Array.isArray(wrapped)) {
    const nested = getField(
      wrapped as Record<string, unknown>,
      ['id', 'purchaseId', 'purchase_id'],
      '',
    ).trim();
    if (nested && nested !== '—') return nested;
  }

  return '';
}

/** True when the purchase was tied to a register session that is now closed. */
function isPurchaseRegisterClosed(record: Record<string, unknown>): boolean {
  const value = record.isRegisterClosed ?? record.is_register_closed;
  return value === true || value === 'true' || value === 1 || value === '1';
}

function nestedRecordName(value: unknown, nameKeys: string[]): string | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const o = value as Record<string, unknown>;
  for (const key of nameKeys) {
    const v = o[key];
    if (typeof v === 'string' && v.trim()) return v.trim();
  }
  return null;
}

function resolveSupplierDisplay(
  r: Record<string, unknown>,
  supplierNameById: Record<string, string>,
): string {
  const fromNested = nestedRecordName(r.supplier ?? r.supplierInfo, [
    'name',
    'supplierName',
    'title',
  ]);
  if (fromNested) return fromNested;

  const plainName = getField(r, ['supplierName', 'supplier_name']);
  if (plainName !== '—') return plainName;

  const id = getField(r, ['supplierId', 'supplier_id']).trim();
  if (id === '—' || !id) return '—';
  return supplierNameById[id] ?? id;
}

type PurchasesClientProps = {
  section: PurchasesSection;
};

type PurchaseSummarySort =
  'recent' | 'oldest' | 'supplier' | 'subtotal_high' | 'subtotal_low';

function purchaseRowDateTs(r: Record<string, unknown>): number {
  const s = getField(r, [
    'receiveDate',
    'receive_date',
    'createdAt',
    'created_at',
  ]).trim();
  const t = Date.parse(s);
  return Number.isFinite(t) ? t : 0;
}

function getPurchaseReferenceNo(r: Record<string, unknown>): string {
  const ref = getField(r, ['refNo', 'ref_no', 'reference'], '').trim();
  return ref === '—' ? '' : ref;
}

function normalizePurchaseReferenceNo(value: string): string {
  return value.trim().toLowerCase();
}

function getTodayDateString(): string {
  const today = new Date();
  const y = today.getFullYear();
  const m = String(today.getMonth() + 1).padStart(2, '0');
  const d = String(today.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function createEmptyInvoiceSnapshot(): PurchaseInvoiceSubmitPayload {
  return {
    purchase_details: {
      supplier: '',
      invoice_date: getTodayDateString(),
      credit_due_date: '',
      reference_no: '',
      payment_method: 'CASH',
      notes: '',
    },
    line_items: [],
    subtotal: 0,
  };
}

function purchaseRowSubtotal(r: Record<string, unknown>): number {
  const v = r.subTotal ?? r.sub_total ?? r.total;
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string') {
    const n = Number(v);
    return Number.isFinite(n) ? n : 0;
  }
  return 0;
}

function getPurchaseLineRows(
  record: Record<string, unknown>,
): Array<Record<string, unknown>> {
  const raw =
    record.items ?? record.lines ?? record.lineItems ?? record.orderItems;
  if (Array.isArray(raw)) return raw as Array<Record<string, unknown>>;
  return [];
}

/** True if this purchase has at least one line item whose name, id, or description contains `query` (case-insensitive). */
function purchaseMatchesItemSearch(
  record: Record<string, unknown>,
  query: string,
): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const lines = getPurchaseLineRows(record);
  if (lines.length === 0) return false;
  return lines.some((line) => {
    const name = getField(
      line,
      ['itemName', 'item_name', 'name', 'productName'],
      '',
    ).toLowerCase();
    const id = getField(
      line,
      ['inventoryItemId', 'inventory_item_id', 'itemId', 'item_id'],
      '',
    ).toLowerCase();
    const desc = getField(line, ['description'], '').toLowerCase();
    return name.includes(q) || id.includes(q) || desc.includes(q);
  });
}

export default function PurchasesClient({ section }: PurchasesClientProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  // session readiness is derived from the scoped admin session when needed
  const [error, setError] = useState('');
  void error;

  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [purchasesLoading, setPurchasesLoading] = useState(false);

  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [inventoryItems, setInventoryItems] = useState<InventoryItem[]>([]);
  const [inventoryCategories, setInventoryCategories] = useState<
    InventoryCategory[]
  >([]);
  const [inventorySubCategories, setInventorySubCategories] = useState<
    InventorySubCategory[]
  >([]);
  const [inventoryBrands, setInventoryBrands] = useState<InventoryBrand[]>([]);
  const [registers, setRegisters] = useState<Register[]>([]);
  const [depsLoading, setDepsLoading] = useState(false);

  const [purchasePage, setPurchasePage] = useState(1);
  const [purchasePageSize, setPurchasePageSize] = useState(10);
  const [purchaseSearchQuery, setPurchaseSearchQuery] = useState('');
  const [purchaseItemSearchQuery, setPurchaseItemSearchQuery] = useState('');
  const [purchaseSort, setPurchaseSort] =
    useState<PurchaseSummarySort>('recent');

  const [submittingPurchase, setSubmittingPurchase] = useState(false);
  const [draftId, setDraftId] = useState('');
  const [restoredInvoiceData, setRestoredInvoiceData] =
    useState<PurchaseInvoiceSubmitPayload | null>(null);
  const [isDraftLoading, setIsDraftLoading] = useState(false);
  const [isDraftSaving, setIsDraftSaving] = useState(false);
  const [lastDraftSavedAt, setLastDraftSavedAt] = useState('');
  const [draftError, setDraftError] = useState('');
  const [draftSnapshot, setDraftSnapshot] =
    useState<PurchaseInvoiceSubmitPayload | null>(null);
  const [invoiceFormKey, setInvoiceFormKey] = useState(0);
  const [activeDraftMeta, setActiveDraftMeta] = useState<PurchaseDraft | null>(
    null,
  );
  const saveSeqRef = useRef(0);
  const latestAppliedSeqRef = useRef(0);
  const draftAutoSaveTimeoutRef = useRef<number | null>(null);
  const ignoredDraftIdsRef = useRef<Set<string>>(new Set());
  const [lastSavedFingerprint, setLastSavedFingerprint] = useState('');

  const cancelScheduledDraftSave = useCallback(() => {
    if (draftAutoSaveTimeoutRef.current !== null) {
      clearTimeout(draftAutoSaveTimeoutRef.current);
      draftAutoSaveTimeoutRef.current = null;
    }
  }, []);

  /** Ignore in-flight draft saves (e.g. after submit or while posting). */
  const invalidatePendingDraftSaves = useCallback(() => {
    cancelScheduledDraftSave();
    saveSeqRef.current += 1;
    latestAppliedSeqRef.current = saveSeqRef.current;
  }, [cancelScheduledDraftSave]);

  const [settlementPurchaseId, setSettlementPurchaseId] = useState('');
  const [settlementAmount, setSettlementAmount] = useState('');
  const [settlementMethod, setSettlementMethod] = useState<string>('CASH');
  const [settlementRegisterId, setSettlementRegisterId] = useState('');
  const [settlementNote, setSettlementNote] = useState('');
  const [submittingSettlement, setSubmittingSettlement] = useState(false);
  const [settlementListPage, setSettlementListPage] = useState(1);
  const [settlementListPageSize, setSettlementListPageSize] = useState(10);

  const getScopedAdminSession = useCallback(() => {
    const session = getAuthSession();
    if (!session) {
      router.replace('/signin');
      return null;
    }
    if (session.user.role !== 'admin') {
      router.replace(ROLE_DASHBOARD_ROUTE[session.user.role]);
      return null;
    }
    if (!session.user.restaurantId) {
      setError('Invalid session scope. Please sign in again.');
      router.replace('/signin');
      return null;
    }
    return session;
  }, [router]);

  const loadPurchases = useCallback(async () => {
    const session = getScopedAdminSession();
    if (!session) return;
    setPurchasesLoading(true);
    setError('');
    try {
      const list = await listPurchases(session.accessToken);
      setPurchases(list);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load purchases.');
    } finally {
      setPurchasesLoading(false);
    }
  }, [getScopedAdminSession]);

  const loadInvoiceDeps = useCallback(async () => {
    const session = getScopedAdminSession();
    if (!session) return;
    setDepsLoading(true);
    setError('');
    try {
      const { listRegisters } = await import('@/lib/auth/api');
      const [
        supList,
        invList,
        categoryList,
        subCategoryList,
        brandList,
        registersList,
      ] = await Promise.all([
        listSuppliers(session.accessToken),
        listInventoryItems(session.accessToken),
        listInventoryCategories(session.accessToken),
        listInventorySubCategories(session.accessToken),
        listInventoryBrands(session.accessToken),
        listRegisters(session.accessToken, session.user.restaurantId),
      ]);
      setSuppliers(supList);
      setInventoryItems(invList);
      setInventoryCategories(categoryList);
      setInventorySubCategories(subCategoryList);
      setInventoryBrands(brandList);
      setRegisters(registersList);
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : 'Failed to load suppliers or inventory.',
      );
    } finally {
      setDepsLoading(false);
    }
  }, [getScopedAdminSession]);

  const handleCreateInventoryItemInline = useCallback(
    async (payload: {
      sku: string;
      name: string;
      categoryId: string;
      subCategoryId?: string;
      brandId?: string;
      unit: string;
      alertEnabled?: boolean;
      minStock?: number;
      expiryDate?: string;
    }) => {
      const session = getScopedAdminSession();
      if (!session) {
        throw new Error('Session not found.');
      }

      try {
        const created = await createInventoryItem(session.accessToken, payload);
        setInventoryItems((prev) => {
          const exists = prev.some(
            (item) =>
              item.id === created.id ||
              item.name.trim().toLowerCase() ===
                created.name.trim().toLowerCase(),
          );
          if (exists) return prev;
          return [...prev, created];
        });
      } catch (err) {
        toast.error(
          err instanceof Error
            ? err.message
            : 'Failed to create inventory item.',
        );
        throw err;
      }
    },
    [getScopedAdminSession],
  );

  const mapDraftToInvoicePayload = useCallback(
    (draft: PurchaseDraft): PurchaseInvoiceSubmitPayload => {
      const payloadRaw = draft.payload;
      const payload =
        payloadRaw &&
        typeof payloadRaw === 'object' &&
        !Array.isArray(payloadRaw)
          ? (payloadRaw as Record<string, unknown>)
          : {};

      const paymentMethod =
        String(
          payload.paymentMethod ?? payload.payment_type ?? 'CASH',
        ).trim() || 'CASH';
      const lineRows = Array.isArray(payload.items) ? payload.items : [];
      const lineItems = lineRows.map((row, index) => {
        const line = row as Record<string, unknown>;
        const quantity = Number(line.quantity ?? line.qty ?? 0);
        const unitPrice = Number(
          line.purchasePrice ?? line.unitPrice ?? line.unit_price ?? 0,
        );
        const totalCandidate = Number(line.total ?? quantity * unitPrice);
        return {
          id: String(line.id ?? `restored-line-${index + 1}`),
          item_name: String(line.itemName ?? line.item_name ?? '').trim(),
          quantity: Number.isFinite(quantity) ? quantity : 0,
          unit_price: Number.isFinite(unitPrice) ? unitPrice : 0,
          total: Number.isFinite(totalCandidate) ? totalCandidate : 0,
        };
      });
      const cleanLines = lineItems.filter(
        (line) => line.item_name && line.quantity > 0,
      );
      const subtotal = cleanLines.reduce((sum, item) => sum + item.total, 0);

      return {
        purchase_details: {
          supplier: String(payload.supplierId ?? payload.supplier ?? '').trim(),
          invoice_date: String(
            payload.receiveDate ?? payload.invoiceDate ?? '',
          ).trim(),
          credit_due_date: String(
            payload.creditDueDate ?? payload.credit_due_date ?? '',
          ).trim(),
          reference_no: String(
            payload.refNo ?? payload.referenceNo ?? payload.reference_no ?? '',
          ).trim(),
          payment_method: paymentMethod.toUpperCase(),
          notes: String(payload.notes ?? '').trim(),
          registerId: String(payload.registerId ?? '').trim(),
        },
        line_items: cleanLines,
        subtotal,
      };
    },
    [],
  );

  const addIgnoredDraftId = useCallback((draftId: string) => {
    const trimmed = draftId.trim();
    if (!trimmed) return;
    ignoredDraftIdsRef.current.add(trimmed);
  }, []);

  const notifyPreviousPurchaseDraftExpired = useCallback(() => {
    toast(
      `Previous purchase draft expired (${PURCHASE_DRAFT_MAX_AGE_HOURS}h limit). Starting a new invoice.`,
      { id: 'purchase-draft-expired-on-load', icon: 'ℹ️' },
    );
  }, []);

  const discardExpiredDrafts = useCallback(
    async (drafts: PurchaseDraft[], accessToken: string) => {
      const expired = drafts.filter((draft) => isPurchaseDraftExpired(draft));
      if (expired.length === 0) return;

      const expiredIds = expired
        .map((draft) => String(draft.id ?? '').trim())
        .filter(Boolean);
      for (const id of expiredIds) {
        ignoredDraftIdsRef.current.add(id);
      }

      for (const id of expiredIds) {
        try {
          await deletePurchaseDraft(accessToken, id);
        } catch {
          // Still treat as discarded locally if delete is unsupported.
        }
      }
    },
    [],
  );

  const snapshotFingerprint = useCallback(
    (snapshot: PurchaseInvoiceSubmitPayload): string => {
      return JSON.stringify({
        header: {
          supplier: snapshot.purchase_details.supplier.trim(),
          invoiceDate: snapshot.purchase_details.invoice_date.trim(),
          creditDueDate: snapshot.purchase_details.credit_due_date.trim(),
          referenceNo: snapshot.purchase_details.reference_no.trim(),
          paymentMethod: snapshot.purchase_details.payment_method
            .trim()
            .toUpperCase(),
          notes: snapshot.purchase_details.notes.trim(),
          registerId: snapshot.purchase_details.registerId?.trim() || '',
        },
        lines: snapshot.line_items.map((line) => ({
          itemName: line.item_name.trim(),
          quantity: line.quantity,
          unitPrice: line.unit_price,
          total: line.total,
        })),
        subtotal: snapshot.subtotal,
      });
    },
    [],
  );

  /** Step 1 — POST /purchases/drafts with an empty payload when starting a new invoice. */
  const initializeNewInvoiceDraft = useCallback(
    async (accessToken: string) => {
      const created = await createPurchaseDraft(accessToken, { payload: {} });
      const newId = created?.id ? String(created.id).trim() : '';
      if (!newId) {
        throw new Error('Draft created but id was missing from response.');
      }

      const emptySnapshot = createEmptyInvoiceSnapshot();
      const savedAtIso = String(
        created?.updatedAt ?? created?.createdAt ?? new Date().toISOString(),
      ).trim();

      setDraftId(newId);
      setActiveDraftMeta(
        created ??
          ({
            id: newId,
            createdAt: savedAtIso,
            updatedAt: savedAtIso,
          } as PurchaseDraft),
      );
      setRestoredInvoiceData(null);
      setLastDraftSavedAt(savedAtIso);
      setLastSavedFingerprint(snapshotFingerprint(emptySnapshot));
      setDraftError('');
    },
    [snapshotFingerprint],
  );

  const loadLatestInvoiceDraft = useCallback(async () => {
    const session = getScopedAdminSession();
    if (!session) return;

    setIsDraftLoading(true);
    setDraftError('');
    try {
      const allDrafts = await listPurchaseDrafts(session.accessToken);
      const visibleDrafts = allDrafts.filter((draft) => {
        const id = String(draft.id ?? '').trim();
        return id && !ignoredDraftIdsRef.current.has(id);
      });

      await discardExpiredDrafts(visibleDrafts, session.accessToken);

      const activeDrafts = visibleDrafts.filter(
        (draft) => !isPurchaseDraftExpired(draft),
      );
      if (activeDrafts.length === 0) {
        if (visibleDrafts.length > 0) {
          notifyPreviousPurchaseDraftExpired();
        }
        await initializeNewInvoiceDraft(session.accessToken);
        return;
      }

      const latest = [...activeDrafts].sort(
        (a, b) =>
          new Date(String(b.updatedAt ?? b.createdAt ?? 0)).getTime() -
          new Date(String(a.updatedAt ?? a.createdAt ?? 0)).getTime(),
      )[0];
      const latestId = String(latest.id ?? '').trim();
      if (!latestId) {
        await initializeNewInvoiceDraft(session.accessToken);
        return;
      }

      const fullDraft = await getPurchaseDraftById(
        session.accessToken,
        latestId,
      );
      if (isPurchaseDraftExpired(fullDraft)) {
        addIgnoredDraftId(latestId);
        try {
          await deletePurchaseDraft(session.accessToken, latestId);
        } catch {
          // ignore
        }
        notifyPreviousPurchaseDraftExpired();
        await initializeNewInvoiceDraft(session.accessToken);
        return;
      }

      const mappedDraft = mapDraftToInvoicePayload(fullDraft);
      setDraftId(latestId);
      setActiveDraftMeta(fullDraft);
      setRestoredInvoiceData(mappedDraft);
      setLastDraftSavedAt(
        String(fullDraft.updatedAt ?? fullDraft.createdAt ?? '').trim(),
      );
      setLastSavedFingerprint(snapshotFingerprint(mappedDraft));
    } catch (e) {
      setDraftError(
        e instanceof Error ? e.message : 'Failed to load purchase draft.',
      );
    } finally {
      setIsDraftLoading(false);
    }
  }, [
    addIgnoredDraftId,
    discardExpiredDrafts,
    getScopedAdminSession,
    initializeNewInvoiceDraft,
    mapDraftToInvoicePayload,
    notifyPreviousPurchaseDraftExpired,
    snapshotFingerprint,
  ]);

  // No sessionReady state — check session via getScopedAdminSession() where needed.

  useEffect(() => {
    Promise.resolve().then(() => {
      const session = getScopedAdminSession();
      if (!session) return;
      if (
        section === 'summary' ||
        section === 'settlement' ||
        section === 'invoice'
      ) {
        void loadInvoiceDeps();
      }
    });
  }, [section, loadInvoiceDeps, getScopedAdminSession]);

  useEffect(() => {
    Promise.resolve().then(() => {
      const session = getScopedAdminSession();
      if (!session) return;
      if (
        section === 'summary' ||
        section === 'settlement' ||
        section === 'invoice'
      ) {
        void loadPurchases();
      }
    });
  }, [section, loadPurchases, getScopedAdminSession]);

  useEffect(() => {
    Promise.resolve().then(() => {
      const session = getScopedAdminSession();
      if (!session) return;
      if (section !== 'invoice') return;
      void loadLatestInvoiceDraft();
    });
  }, [section, loadLatestInvoiceDraft, getScopedAdminSession]);

  const supplierNameById = useMemo(() => {
    const m: Record<string, string> = {};
    for (const s of suppliers) {
      m[s.id] = s.name;
    }
    return m;
  }, [suppliers]);

  const existingPurchaseReferenceNos = useMemo(
    () =>
      purchases
        .map((purchase) =>
          getPurchaseReferenceNo(purchase as Record<string, unknown>),
        )
        .filter(Boolean),
    [purchases],
  );

  const lastPurchaseReferenceNo = useMemo(() => {
    const withRef = purchases
      .map((purchase) => {
        const row = purchase as Record<string, unknown>;
        const refNo = getPurchaseReferenceNo(row);
        if (!refNo) return null;
        return { refNo, ts: purchaseRowDateTs(row) };
      })
      .filter(
        (entry): entry is { refNo: string; ts: number } => entry !== null,
      );

    if (withRef.length === 0) return '';

    withRef.sort((a, b) => {
      if (a.ts !== b.ts) return a.ts - b.ts;
      return a.refNo.localeCompare(b.refNo);
    });

    return withRef[withRef.length - 1]?.refNo ?? '';
  }, [purchases]);

  const creditOnly =
    section === 'summary' &&
    (searchParams.get('status') ?? '').trim().toLowerCase() === 'credit';

  const purchasesFiltered = useMemo(() => {
    const q = purchaseSearchQuery.trim().toLowerCase();
    const itemQ = purchaseItemSearchQuery.trim().toLowerCase();

    let list = purchases;
    if (creditOnly) {
      list = list.filter((p) => {
        const r = p as Record<string, unknown>;
        return isCreditPurchasePayment(
          getField(r, ['paymentMethod', 'payment_method'], ''),
          getField(r, ['paymentStatus', 'payment_status'], ''),
        );
      });
    }
    if (q) {
      list = list.filter((p) => {
        const r = p as Record<string, unknown>;
        const dateRaw = getField(r, [
          'receiveDate',
          'receive_date',
          'createdAt',
          'created_at',
        ]);
        const supplier = resolveSupplierDisplay(r, supplierNameById);
        const hay = [
          dateRaw,
          formatDateForDisplay(dateRaw),
          getField(r, ['refNo', 'ref_no', 'reference']),
          supplier,
          getField(r, ['paymentMethod', 'payment_method']),
          humanizeCodeLabel(getField(r, ['paymentStatus', 'payment_status'])),
          formatMoneyOrDash(r.subTotal ?? r.sub_total ?? r.total),
        ]
          .join(' ')
          .toLowerCase();
        return hay.includes(q);
      });
    }
    if (itemQ) {
      list = list.filter((p) =>
        purchaseMatchesItemSearch(p as Record<string, unknown>, itemQ),
      );
    }
    return list;
  }, [
    purchases,
    creditOnly,
    purchaseSearchQuery,
    purchaseItemSearchQuery,
    supplierNameById,
  ]);

  const purchasesSorted = useMemo(() => {
    const list = [...purchasesFiltered];
    if (purchaseSort === 'recent') {
      list.sort(
        (a, b) =>
          purchaseRowDateTs(b as Record<string, unknown>) -
          purchaseRowDateTs(a as Record<string, unknown>),
      );
    } else if (purchaseSort === 'oldest') {
      list.sort(
        (a, b) =>
          purchaseRowDateTs(a as Record<string, unknown>) -
          purchaseRowDateTs(b as Record<string, unknown>),
      );
    } else if (purchaseSort === 'supplier') {
      list.sort((a, b) => {
        const ra = a as Record<string, unknown>;
        const rb = b as Record<string, unknown>;
        return resolveSupplierDisplay(ra, supplierNameById).localeCompare(
          resolveSupplierDisplay(rb, supplierNameById),
          undefined,
          { sensitivity: 'base' },
        );
      });
    } else if (purchaseSort === 'subtotal_high') {
      list.sort(
        (a, b) =>
          purchaseRowSubtotal(b as Record<string, unknown>) -
          purchaseRowSubtotal(a as Record<string, unknown>),
      );
    } else {
      list.sort(
        (a, b) =>
          purchaseRowSubtotal(a as Record<string, unknown>) -
          purchaseRowSubtotal(b as Record<string, unknown>),
      );
    }
    return list;
  }, [purchasesFiltered, purchaseSort, supplierNameById]);

  const purchaseTotalPages = Math.max(
    1,
    Math.ceil(purchasesSorted.length / purchasePageSize),
  );
  const effectivePurchasePage = Math.min(
    Math.max(1, purchasePage),
    purchaseTotalPages,
  );
  const purchasePaged = useClientPagedSlice(
    purchasesSorted,
    effectivePurchasePage,
    purchasePageSize,
  );

  const resolveInventoryItemId = useCallback(
    (itemName: string) => {
      const normalized = itemName.trim().toLowerCase();
      const match = inventoryItems.find(
        (i) => i.name.trim().toLowerCase() === normalized,
      );
      return match?.id ?? '';
    },
    [inventoryItems],
  );

  const handlePurchaseInvoiceSubmit = async (
    data: PurchaseInvoiceSubmitPayload,
  ) => {
    const session = getScopedAdminSession();
    if (!session) return;

    const refNo = data.purchase_details.reference_no.trim();
    const normalizedRefNo = normalizePurchaseReferenceNo(refNo);
    if (
      normalizedRefNo &&
      existingPurchaseReferenceNos.some(
        (existingRef) =>
          normalizePurchaseReferenceNo(existingRef) === normalizedRefNo,
      )
    ) {
      toast.error('This reference number is already used by another purchase.');
      throw new Error('Duplicate reference number');
    }

    const receiveDate = data.purchase_details.invoice_date.trim();
    if (receiveDate > getTodayDateString()) {
      toast.error('Receive date cannot be in the future.');
      throw new Error('Future receive date');
    }

    const computedSubtotal = data.line_items.reduce(
      (acc, row) => acc + row.total,
      0,
    );
    if (!Number.isFinite(computedSubtotal) || computedSubtotal <= 0) {
      toast.error('Subtotal is invalid. Check your line items.');
      throw new Error('Invalid subtotal');
    }

    const payloadItems = data.line_items.map((item) => {
      const inventoryItemId = resolveInventoryItemId(item.item_name);
      return {
        inventoryItemId,
        itemName: item.item_name.trim(),
        quantity: item.quantity,
        description: '',
        purchasePrice: item.unit_price,
        sellingPrice: 0,
        total: item.total,
      };
    });

    const unresolved = payloadItems.filter((row) => !row.inventoryItemId);
    if (unresolved.length > 0) {
      toast.error(
        `These items must match inventory names exactly: ${unresolved.map((r) => r.itemName).join(', ')}`,
      );
      throw new Error('Unresolved inventory items');
    }

    setSubmittingPurchase(true);
    invalidatePendingDraftSaves();
    setDraftError('');
    let activeDraftId = draftId.trim();
    try {
      if (!activeDraftId) {
        const created = await createPurchaseDraft(session.accessToken, {
          payload: {},
        });
        activeDraftId = created?.id ? String(created.id).trim() : '';
        if (!activeDraftId) {
          throw new Error('Failed to create purchase draft.');
        }
      }

      await updatePurchaseDraft(session.accessToken, activeDraftId, {
        payload: toDraftPayload(data),
      });
      const postResult = await postPurchaseDraft(
        session.accessToken,
        activeDraftId,
      );
      const postedPurchaseId = extractPostedPurchaseId(postResult);
      const paymentMethod = data.purchase_details.payment_method
        .trim()
        .toUpperCase();

      addIgnoredDraftId(activeDraftId);
      if (paymentMethod === 'CREDIT') {
        toast.success(
          'Credit purchase created. Record settlement payments under Purchases → Settlement.',
        );
      } else {
        toast.success('Purchase created successfully.');
      }
      setDraftSnapshot(null);
      setLastDraftSavedAt('');
      setDraftError('');
      setLastSavedFingerprint('');
      await initializeNewInvoiceDraft(session.accessToken);
      setInvoiceFormKey((prev) => prev + 1);
      void loadPurchases();

      if (paymentMethod === 'CREDIT' && postedPurchaseId) {
        router.push(
          `/manage-purchases/settlement?purchaseId=${encodeURIComponent(postedPurchaseId)}`,
        );
      }
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Failed to create purchase.',
      );
      throw err;
    } finally {
      setSubmittingPurchase(false);
    }
  };

  const toDraftPayload = useCallback(
    (data: PurchaseInvoiceSubmitPayload) => {
      const paymentMethod =
        data.purchase_details.payment_method.trim() || 'CASH';
      const items = data.line_items
        .filter((item) => item.item_name.trim() && item.quantity > 0)
        .map((item) => ({
          itemName: item.item_name.trim(),
          quantity: item.quantity,
          description: '',
          purchasePrice: item.unit_price,
          sellingPrice: 0,
          total: item.total,
          ...(resolveInventoryItemId(item.item_name)
            ? { inventoryItemId: resolveInventoryItemId(item.item_name) }
            : {}),
        }));
      return {
        supplierId: data.purchase_details.supplier.trim(),
        receiveDate: data.purchase_details.invoice_date.trim(),
        creditDueDate:
          paymentMethod.toUpperCase() === 'CREDIT'
            ? data.purchase_details.credit_due_date.trim()
            : '',
        notes: data.purchase_details.notes.trim(),
        refNo: data.purchase_details.reference_no.trim(),
        paymentMethod,
        subTotal: data.subtotal,
        ...(data.purchase_details.registerId
          ? { registerId: data.purchase_details.registerId }
          : {}),
        items,
        ...(paymentMethod === 'CASH' && data.purchase_details.registerId
          ? { registerId: data.purchase_details.registerId }
          : {}),
      };
    },
    [resolveInventoryItemId],
  );

  const saveInvoiceDraft = useCallback(
    async (snapshot: PurchaseInvoiceSubmitPayload, fingerprint: string) => {
      const session = getScopedAdminSession();
      if (!session) return;

      const savedId = draftId.trim();
      if (!savedId) return;

      const seq = ++saveSeqRef.current;
      setIsDraftSaving(true);
      setDraftError('');
      try {
        const draftBody = toDraftPayload(snapshot);
        const payload = { payload: draftBody };
        const savedAtIso = new Date().toISOString();

        const updated = await updatePurchaseDraft(
          session.accessToken,
          savedId,
          payload,
        );
        if (seq >= latestAppliedSeqRef.current) {
          latestAppliedSeqRef.current = seq;
          setActiveDraftMeta({
            ...updated,
            updatedAt: String(
              updated.updatedAt ?? updated.createdAt ?? savedAtIso,
            ),
          });
          setLastDraftSavedAt(savedAtIso);
          setLastSavedFingerprint(fingerprint);
        }
      } catch (e) {
        if (seq >= latestAppliedSeqRef.current) {
          latestAppliedSeqRef.current = seq;
          setDraftError(
            e instanceof Error ? e.message : 'Failed to save draft.',
          );
        }
      } finally {
        if (seq >= latestAppliedSeqRef.current) {
          setIsDraftSaving(false);
        }
      }
    },
    [draftId, getScopedAdminSession, toDraftPayload],
  );

  const handleDiscardDraft = useCallback(async () => {
    invalidatePendingDraftSaves();
    const session = getScopedAdminSession();
    const id = draftId.trim();

    if (id) {
      addIgnoredDraftId(id);
      if (session) {
        try {
          await deletePurchaseDraft(session.accessToken, id);
        } catch {
          // ignore
        }
      }
    }

    setDraftSnapshot(null);
    setLastDraftSavedAt('');
    setDraftError('');
    setIsDraftSaving(false);
    setLastSavedFingerprint('');

    if (session) {
      try {
        await initializeNewInvoiceDraft(session.accessToken);
      } catch (err) {
        setDraftId('');
        setActiveDraftMeta(null);
        setRestoredInvoiceData(null);
        setDraftError(
          err instanceof Error
            ? err.message
            : 'Failed to start a new purchase draft.',
        );
      }
    } else {
      setDraftId('');
      setActiveDraftMeta(null);
      setRestoredInvoiceData(null);
    }

    setInvoiceFormKey((prev) => prev + 1);
    toast.success('Draft discarded. Starting a new invoice.');
  }, [
    addIgnoredDraftId,
    draftId,
    getScopedAdminSession,
    initializeNewInvoiceDraft,
    invalidatePendingDraftSaves,
  ]);

  const draftStatusLabel = useMemo(() => {
    if (isDraftSaving) return 'Saving draft...';
    const parts = ['Draft active'];
    if (lastDraftSavedAt) {
      parts.push(`last saved ${formatDateTimeForDisplay(lastDraftSavedAt)}`);
    }
    if (activeDraftMeta) {
      parts.push(
        `${formatPurchaseDraftRemainingLabel(getPurchaseDraftRemainingMs(activeDraftMeta))} of ${PURCHASE_DRAFT_MAX_AGE_HOURS}h`,
      );
    }
    return `${parts.join(' · ')}.`;
  }, [activeDraftMeta, isDraftSaving, lastDraftSavedAt]);

  const clearExpiredActiveDraft = useCallback(async () => {
    const session = getScopedAdminSession();
    const id = draftId.trim();
    if (!session || !id) return;

    addIgnoredDraftId(id);
    try {
      await deletePurchaseDraft(session.accessToken, id);
    } catch {
      // ignore
    }
    invalidatePendingDraftSaves();
    setDraftSnapshot(null);
    setLastDraftSavedAt('');
    setLastSavedFingerprint('');
    setDraftError('');
    toast(
      `Purchase draft expired (${PURCHASE_DRAFT_MAX_AGE_HOURS}h limit). Starting a new invoice.`,
      { id: 'purchase-draft-expired-active', icon: 'ℹ️' },
    );

    try {
      await initializeNewInvoiceDraft(session.accessToken);
    } catch (err) {
      setDraftId('');
      setActiveDraftMeta(null);
      setRestoredInvoiceData(null);
      setDraftError(
        err instanceof Error
          ? err.message
          : 'Failed to start a new purchase draft.',
      );
    }

    setInvoiceFormKey((prev) => prev + 1);
  }, [
    addIgnoredDraftId,
    draftId,
    getScopedAdminSession,
    initializeNewInvoiceDraft,
    invalidatePendingDraftSaves,
  ]);

  useEffect(() => {
    if (section !== 'invoice' || !draftId.trim() || !activeDraftMeta)
      return undefined;

    const tick = () => {
      if (isPurchaseDraftExpired(activeDraftMeta)) {
        void clearExpiredActiveDraft();
      }
    };

    tick();
    const intervalId = window.setInterval(tick, 60_000);
    return () => window.clearInterval(intervalId);
  }, [section, draftId, activeDraftMeta, clearExpiredActiveDraft]);

  const hasPendingDraftChanges = useMemo(() => {
    if (!draftSnapshot || !draftId.trim()) return false;
    const fingerprint = snapshotFingerprint(draftSnapshot);
    return fingerprint !== lastSavedFingerprint;
  }, [draftId, draftSnapshot, snapshotFingerprint, lastSavedFingerprint]);

  const handleRetryDraftSave = useCallback(() => {
    if (!draftSnapshot || !draftId.trim()) return;
    const fingerprint = snapshotFingerprint(draftSnapshot);
    if (fingerprint === lastSavedFingerprint && !draftError) return;
    void saveInvoiceDraft(draftSnapshot, fingerprint);
  }, [
    draftError,
    draftId,
    draftSnapshot,
    saveInvoiceDraft,
    snapshotFingerprint,
    lastSavedFingerprint,
  ]);

  useEffect(() => {
    cancelScheduledDraftSave();

    const session = getAuthSession();
    if (!session || session.user.role !== 'admin' || !session.user.restaurantId)
      return undefined;
    if (section !== 'invoice') return undefined;
    if (submittingPurchase) return undefined;
    if (!draftId.trim()) return undefined;
    if (!draftSnapshot) return undefined;
    const fingerprint = snapshotFingerprint(draftSnapshot);
    if (fingerprint === lastSavedFingerprint) return undefined;

    draftAutoSaveTimeoutRef.current = window.setTimeout(() => {
      draftAutoSaveTimeoutRef.current = null;
      void saveInvoiceDraft(draftSnapshot, fingerprint);
    }, 900);

    return () => {
      cancelScheduledDraftSave();
    };
  }, [
    section,
    draftId,
    draftSnapshot,
    saveInvoiceDraft,
    snapshotFingerprint,
    lastSavedFingerprint,
    cancelScheduledDraftSave,
    submittingPurchase,
  ]);

  useEffect(() => {
    if (section !== 'invoice') return;
    const shouldWarn = isDraftSaving || hasPendingDraftChanges;
    if (!shouldWarn) return;

    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };

    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [section, isDraftSaving, hasPendingDraftChanges]);

  const handleSettlement = async (e: React.FormEvent) => {
    e.preventDefault();
    const session = getScopedAdminSession();
    if (!session) return;

    if (!settlementPurchaseId.trim()) {
      toast.error('Select a purchase.');
      return;
    }

    const amount = Number(settlementAmount);
    if (!Number.isFinite(amount) || amount <= 0) {
      toast.error('Enter a valid settlement amount.');
      return;
    }
    if (
      selectedSettlementOutstanding != null &&
      amount > selectedSettlementOutstanding
    ) {
      toast.error(
        `Amount exceeds outstanding balance (${selectedSettlementOutstanding}).`,
      );
      return;
    }

    if (settlementMethod === 'CASH' && !settlementRegisterId) {
      toast.error('A register must be selected when payment method is Cash.');
      return;
    }

    setSubmittingSettlement(true);
    const purchaseId = settlementPurchaseId.trim();
    try {
      await settlePurchaseCredit(session.accessToken, purchaseId, {
        amount,
        method: settlementMethod.trim() || 'CASH',
        note: settlementNote.trim(),
        ...(settlementMethod === 'CASH' && settlementRegisterId
          ? { registerId: settlementRegisterId }
          : {}),
      });

      const updatedPurchases = await listPurchases(session.accessToken);
      setPurchases(updatedPurchases);

      const updatedPurchase = updatedPurchases.find(
        (purchase) => purchase.id === purchaseId,
      );
      const stillNeedsSettlement = updatedPurchase
        ? isPurchaseEligibleForCreditSettlement(
            updatedPurchase as Record<string, unknown>,
          )
        : false;

      setSettlementAmount('');
      setSettlementNote('');

      if (stillNeedsSettlement) {
        toast.success(
          'Partial settlement recorded. Outstanding balance updated.',
        );
        return;
      }

      setSettlementPurchaseId('');
      toast.success('Purchase fully settled.');
      router.push('/manage-purchases/summary');
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Failed to settle credit.',
      );
    } finally {
      setSubmittingSettlement(false);
    }
  };

  const creditCandidates = useMemo(
    () => listPurchasesEligibleForCreditSettlement(purchases),
    [purchases],
  );

  const settlementOptions = creditCandidates;
  const settlementMethods = PAYMENT_METHODS.filter((m) => m !== 'CREDIT');
  const selectedSettlementPurchase = useMemo(
    () =>
      settlementOptions.find(
        (purchase) => purchase.id === settlementPurchaseId,
      ) ?? null,
    [settlementOptions, settlementPurchaseId],
  );
  const selectedSettlementOutstanding = selectedSettlementPurchase
    ? getPurchaseOutstandingAmount(
        selectedSettlementPurchase as Record<string, unknown>,
      )
    : null;
  const settlementPurchaseFromQuery =
    searchParams.get('purchaseId')?.trim() ?? '';

  const loadSettlementIntoForm = useCallback(
    (purchaseId: string) => {
      const purchase =
        settlementOptions.find((row) => row.id === purchaseId) ?? null;
      if (!purchase) {
        toast.error('Settlement not found.');
        return;
      }
      const outstanding = getPurchaseOutstandingAmount(
        purchase as Record<string, unknown>,
      );
      setSettlementPurchaseId(purchaseId);
      setSettlementAmount(
        outstanding != null && outstanding > 0 ? String(outstanding) : '',
      );
      requestAnimationFrame(() => {
        document
          .getElementById('settlement-details-card')
          ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    },
    [settlementOptions],
  );

  const settlementListPaged = useClientPagedSlice(
    settlementOptions,
    settlementListPage,
    settlementListPageSize,
  );

  useEffect(() => {
    if (section !== 'settlement') return;
    if (!settlementPurchaseFromQuery) return;
    if (settlementPurchaseId) return;
    const existsInOptions = settlementOptions.some(
      (purchase) => purchase.id === settlementPurchaseFromQuery,
    );
    if (existsInOptions) {
      Promise.resolve().then(() =>
        loadSettlementIntoForm(settlementPurchaseFromQuery),
      );
    }
  }, [
    section,
    settlementOptions,
    settlementPurchaseFromQuery,
    settlementPurchaseId,
    loadSettlementIntoForm,
  ]);

  useEffect(() => {
    if (!settlementPurchaseId) return;
    const stillAvailable = settlementOptions.some(
      (purchase) => purchase.id === settlementPurchaseId,
    );
    if (!stillAvailable) {
      Promise.resolve().then(() => {
        setSettlementPurchaseId('');
        setSettlementAmount('');
      });
    }
  }, [settlementOptions, settlementPurchaseId]);

  const scopedSession = getScopedAdminSession();
  if (!scopedSession) {
    return <AppLoader message="Loading purchases..." />;
  }

  const showInitialPurchasesLoader =
    (section === 'summary' || section === 'settlement') &&
    purchasesLoading &&
    purchases.length === 0;
  const showInitialInvoiceLoader =
    section === 'invoice' &&
    depsLoading &&
    suppliers.length === 0 &&
    inventoryItems.length === 0;

  if (showInitialPurchasesLoader) {
    return <AppLoader message="Loading purchases..." />;
  }

  if (showInitialInvoiceLoader) {
    return <AppLoader message="Loading suppliers and inventory..." />;
  }

  return (
    <section className="space-y-6 rounded-2xl border border-gray-200 bg-white p-5 sm:p-6 dark:border-gray-800 dark:bg-white/3">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between lg:gap-4">
        <h1 className="min-w-0 shrink-0 text-2xl font-semibold text-gray-800 dark:text-white/90">
          {titles[section]}
        </h1>
        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-end sm:gap-4 lg:min-w-0 lg:flex-1">
          {section === 'summary' &&
          !purchasesLoading &&
          purchases.length > 0 ? (
            <div className="flex min-w-0 items-center gap-2">
              <span className="shrink-0 text-sm font-medium text-gray-700 dark:text-gray-400">
                Sort
              </span>
              <select
                id="purchases-summary-sort"
                value={purchaseSort}
                onChange={(e) =>
                  setPurchaseSort(e.target.value as PurchaseSummarySort)
                }
                className={summaryHeaderSortClass}
              >
                <option value="recent">Date (newest first)</option>
                <option value="oldest">Date (oldest first)</option>
                <option value="supplier">Supplier (A–Z)</option>
                <option value="subtotal_high">Subtotal (high to low)</option>
                <option value="subtotal_low">Subtotal (low to high)</option>
              </select>
            </div>
          ) : null}
          {section === 'settlement' ? (
            <Button
              type="submit"
              form="purchases-settlement-form"
              size="sm"
              className="shrink-0"
              disabled={submittingSettlement || purchases.length === 0}
            >
              {submittingSettlement ? 'Saving...' : 'Record settlement'}
            </Button>
          ) : null}
        </div>
      </div>

      {section === 'summary' ? (
        <div className="space-y-4">
          {creditOnly ? (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-brand-200 bg-brand-50 px-4 py-2.5 dark:border-brand-500/30 dark:bg-brand-500/10">
              <p className="text-sm text-brand-700 dark:text-brand-300">
                Showing credit purchases only.
              </p>
              <button
                type="button"
                onClick={() => router.push('/manage-purchases/summary')}
                className="shrink-0 rounded-md border border-brand-300 px-2.5 py-1 text-xs text-brand-700 hover:bg-brand-100 dark:border-brand-500/50 dark:text-brand-300 dark:hover:bg-brand-500/15"
              >
                Show all purchases
              </button>
            </div>
          ) : null}
          <div className="overflow-hidden rounded-xl border border-gray-200 dark:border-gray-800">
            {!purchasesLoading && purchases.length > 0 ? (
              <div className="border-b border-gray-200 p-4 dark:border-gray-800">
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <div className={invoiceFieldWrap}>
                    <Label
                      htmlFor="purchases-summary-search"
                      className="text-xs font-medium text-gray-600 dark:text-gray-400"
                    >
                      Search purchases
                    </Label>
                    <Input
                      id="purchases-summary-search"
                      type="text"
                      value={purchaseSearchQuery}
                      onChange={(e) => {
                        setPurchaseSearchQuery(e.target.value);
                        setPurchasePage(1);
                      }}
                      placeholder="Date, ref, supplier, payment, status, amount…"
                      className="h-10!"
                    />
                  </div>
                  <div className={invoiceFieldWrap}>
                    <Label
                      htmlFor="purchases-summary-item-search"
                      className="text-xs font-medium text-gray-600 dark:text-gray-400"
                    >
                      Search by line item
                    </Label>
                    <Input
                      id="purchases-summary-item-search"
                      type="text"
                      value={purchaseItemSearchQuery}
                      onChange={(e) => {
                        setPurchaseItemSearchQuery(e.target.value);
                        setPurchasePage(1);
                      }}
                      placeholder="Item name or inventory item ID…"
                      className="h-10!"
                    />
                  </div>
                </div>
              </div>
            ) : null}
            <div className="p-4">
              <AdminTableFrame>
                <Table className="divide-y divide-gray-200 dark:divide-gray-700">
                  <TableHeader>
                    <TableRow className="text-left text-xs uppercase tracking-wider text-gray-500 dark:text-gray-400">
                      <TableCell isHeader className="px-3 py-3">
                        Date
                      </TableCell>
                      <TableCell isHeader className="px-3 py-3">
                        Ref
                      </TableCell>
                      <TableCell isHeader className="px-3 py-3">
                        Supplier
                      </TableCell>
                      <TableCell isHeader className="px-3 py-3">
                        Payment
                      </TableCell>
                      <TableCell isHeader className="px-3 py-3">
                        Status
                      </TableCell>
                      <TableCell isHeader className="px-3 py-3 text-right">
                        Subtotal
                      </TableCell>
                      <TableCell isHeader className="px-3 py-3 text-right">
                        Action
                      </TableCell>
                    </TableRow>
                  </TableHeader>
                  <TableBody className="divide-y divide-gray-100 dark:divide-gray-800">
                    {purchasesLoading ? (
                      <TableRow>
                        <TableCell
                          colSpan={7}
                          className="px-3 py-8 text-sm text-gray-500 dark:text-gray-400"
                        >
                          Loading purchases...
                        </TableCell>
                      </TableRow>
                    ) : purchases.length === 0 ? (
                      <TableRow>
                        <TableCell
                          colSpan={7}
                          className="px-3 py-8 text-sm text-gray-500 dark:text-gray-400"
                        >
                          No purchases yet.
                        </TableCell>
                      </TableRow>
                    ) : purchasesSorted.length === 0 ? (
                      <TableRow>
                        <TableCell
                          colSpan={7}
                          className="px-3 py-8 text-sm text-gray-500 dark:text-gray-400"
                        >
                          No purchases match your search.
                        </TableCell>
                      </TableRow>
                    ) : (
                      purchasePaged.slice.map((row) => {
                        const r = row as Record<string, unknown>;
                        const paymentMethod = getField(
                          r,
                          ['paymentMethod', 'payment_method'],
                          '',
                        );
                        const paymentStatus = getField(
                          r,
                          ['paymentStatus', 'payment_status'],
                          '',
                        );
                        const outstandingAmount =
                          getPurchaseOutstandingAmount(r);
                        const registerClosed = isPurchaseRegisterClosed(r);
                        // A closed register session doesn't stop settling the
                        // remaining credit balance.
                        const showOutstanding =
                          outstandingAmount != null &&
                          outstandingAmount > 0 &&
                          canSettlePurchaseCredit(
                            paymentMethod,
                            paymentStatus,
                            outstandingAmount,
                          );
                        return (
                          <TableRow
                            key={row.id}
                            className={
                              registerClosed
                                ? 'bg-gray-50 dark:bg-white/5'
                                : 'bg-white dark:bg-transparent'
                            }
                          >
                            <TableCell className="px-3 py-3 text-sm text-gray-800 dark:text-gray-100">
                              <div className="flex flex-wrap items-center gap-2">
                                <span>
                                  {formatDateForDisplay(
                                    getField(r, [
                                      'receiveDate',
                                      'receive_date',
                                      'createdAt',
                                      'created_at',
                                    ]),
                                  )}
                                </span>
                                {registerClosed ? (
                                  <span className="rounded-md bg-gray-200 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-gray-600 dark:bg-gray-700 dark:text-gray-300">
                                    Register closed
                                  </span>
                                ) : null}
                              </div>
                            </TableCell>
                            <TableCell className="px-3 py-3 text-sm text-gray-600 dark:text-gray-300">
                              {getField(r, ['refNo', 'ref_no', 'reference'])}
                            </TableCell>
                            <TableCell className="px-3 py-3 text-sm text-gray-600 dark:text-gray-300">
                              {resolveSupplierDisplay(r, supplierNameById)}
                            </TableCell>
                            <TableCell className="px-3 py-3 text-sm text-gray-600 dark:text-gray-300">
                              {formatPaymentMethodCode(
                                getField(r, [
                                  'paymentMethod',
                                  'payment_method',
                                ]),
                              )}
                            </TableCell>
                            <TableCell className="px-3 py-3 text-sm text-gray-600 dark:text-gray-300">
                              <div className="flex items-center gap-1.5">
                                <span>
                                  {humanizeCodeLabel(
                                    getField(r, [
                                      'paymentStatus',
                                      'payment_status',
                                    ]),
                                  )}
                                </span>
                                {showOutstanding ? (
                                  <span className="font-semibold text-error-600 dark:text-error-400">
                                    (Outstanding:{' '}
                                    {formatMoney(outstandingAmount)})
                                  </span>
                                ) : null}
                              </div>
                            </TableCell>
                            <TableCell className="px-3 py-3 text-right text-sm text-gray-800 dark:text-gray-100">
                              {formatMoneyOrDash(
                                r.subTotal ?? r.sub_total ?? r.total,
                              )}
                            </TableCell>
                            <TableCell className="px-3 py-3 text-right">
                              <div className="flex flex-wrap items-center justify-end gap-2">
                                {showOutstanding ? (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      router.push(
                                        `/manage-purchases/settlement?purchaseId=${encodeURIComponent(row.id)}`,
                                      )
                                    }
                                    className="rounded-md border border-gray-300 px-2.5 py-1 text-xs text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800"
                                  >
                                    Settle
                                  </button>
                                ) : null}
                                <button
                                  type="button"
                                  onClick={() => {
                                    const refNo = getField(r, [
                                      'refNo',
                                      'ref_no',
                                      'reference',
                                    ]);
                                    const targetId =
                                      refNo && refNo !== '—' ? refNo : row.id;
                                    router.push(
                                      `/manage-purchases/summary/${encodeURIComponent(targetId)}`,
                                    );
                                  }}
                                  className="rounded-md border border-gray-300 px-2.5 py-1 text-xs text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800"
                                >
                                  View
                                </button>
                              </div>
                            </TableCell>
                          </TableRow>
                        );
                      })
                    )}
                  </TableBody>
                </Table>
              </AdminTableFrame>
              {!purchasesLoading &&
              purchases.length > 0 &&
              purchasesSorted.length > 0 ? (
                <ClientTablePagination
                  page={purchasePaged.safePage}
                  totalPages={purchasePaged.totalPages}
                  totalItems={purchasePaged.total}
                  pageSize={purchasePageSize}
                  rangeFrom={purchasePaged.rangeFrom}
                  rangeTo={purchasePaged.rangeTo}
                  onPageChange={setPurchasePage}
                  onPageSizeChange={(size) => {
                    setPurchasePageSize(size);
                    setPurchasePage(1);
                  }}
                  disabled={purchasesLoading}
                />
              ) : null}
            </div>
          </div>
        </div>
      ) : null}

      {section === 'invoice' ? (
        <div>
          {isDraftLoading ? (
            <div className="mb-4 rounded-lg border border-blue-light-300 bg-blue-light-50 px-3 py-2 text-sm text-blue-light-800 dark:border-blue-light-500/40 dark:bg-blue-light-500/10 dark:text-blue-light-300">
              Loading latest draft...
            </div>
          ) : null}
          {!isDraftLoading && draftError ? (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-error-200 bg-error-50 px-3 py-2 text-sm text-error-700 dark:border-error-500/40 dark:bg-error-500/10 dark:text-error-300">
              <span>{draftError}</span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={handleRetryDraftSave}
                disabled={isDraftSaving || !draftSnapshot}
              >
                {isDraftSaving ? 'Saving...' : 'Retry save'}
              </Button>
            </div>
          ) : null}
          {!isDraftLoading && !draftError && draftId ? (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-success-200 bg-success-50 px-3 py-2 text-sm text-success-700 dark:border-success-500/40 dark:bg-success-500/10 dark:text-success-300">
              <span>{draftStatusLabel}</span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => void handleDiscardDraft()}
              >
                Discard draft
              </Button>
            </div>
          ) : null}
          {depsLoading ? (
            <AppLoader message="Loading suppliers and inventory..." />
          ) : (
            <PurchaseInvoiceUI
              key={`invoice-form-${invoiceFormKey}`}
              suppliers={suppliers}
              registers={registers}
              inventoryItems={inventoryItems}
              inventoryCategories={inventoryCategories}
              inventorySubCategories={inventorySubCategories}
              inventoryBrands={inventoryBrands}
              onSubmit={handlePurchaseInvoiceSubmit}
              onCreateInventoryItem={handleCreateInventoryItemInline}
              isLoading={submittingPurchase}
              initialData={restoredInvoiceData}
              onDraftChange={setDraftSnapshot}
              existingReferenceNos={existingPurchaseReferenceNos}
              lastReferenceNo={lastPurchaseReferenceNo}
            />
          )}
        </div>
      ) : null}

      {section === 'settlement' ? (
        <form
          id="purchases-settlement-form"
          className="space-y-6"
          onSubmit={handleSettlement}
        >
          {purchasesLoading ? (
            <AppLoader message="Loading purchases..." />
          ) : (
            <>
              {creditCandidates.length === 0 && purchases.length > 0 ? (
                <div className="rounded-lg border border-amber-200 bg-amber-50/80 px-3 py-3 text-sm text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
                  No pending credit settlements found. Completed or fully paid
                  purchases are hidden.
                </div>
              ) : null}

              <div
                id="settlement-details-card"
                className="rounded-xl border border-gray-200 bg-gray-50/80 p-5 dark:border-gray-800 dark:bg-gray-900/20"
              >
                <h2 className="mb-4 text-sm font-semibold text-gray-800 dark:text-white/90">
                  Settlement details
                </h2>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className={`${invoiceFieldWrap} sm:col-span-2`}>
                    <Label htmlFor="settle-purchase">Purchase</Label>
                    <select
                      id="settle-purchase"
                      value={settlementPurchaseId}
                      onChange={(e) => {
                        const nextId = e.target.value;
                        setSettlementPurchaseId(nextId);
                        if (!nextId) {
                          setSettlementAmount('');
                          return;
                        }
                        const purchase =
                          settlementOptions.find((row) => row.id === nextId) ??
                          null;
                        const outstanding = purchase
                          ? getPurchaseOutstandingAmount(
                              purchase as Record<string, unknown>,
                            )
                          : null;
                        setSettlementAmount(
                          outstanding != null && outstanding > 0
                            ? String(outstanding)
                            : '',
                        );
                      }}
                      className={invoiceSelectClass}
                      required
                    >
                      <option value="">Select purchase</option>
                      {settlementOptions.map((p) => {
                        const r = p as Record<string, unknown>;
                        const label = `${getField(r, ['refNo', 'ref_no'])} · ${formatDateTimeForDisplay(
                          getField(r, [
                            'receiveDate',
                            'receive_date',
                            'createdAt',
                            'created_at',
                          ]),
                        )} · ${resolveSupplierDisplay(r, supplierNameById)}`;
                        return (
                          <option key={p.id} value={p.id}>
                            {label}
                          </option>
                        );
                      })}
                    </select>
                  </div>
                  <div className={invoiceFieldWrap}>
                    <Label htmlFor="settle-outstanding">
                      Amount to be Settled
                    </Label>
                    <Input
                      id="settle-outstanding"
                      type="text"
                      value={
                        selectedSettlementOutstanding != null
                          ? formatMoney(selectedSettlementOutstanding)
                          : ''
                      }
                      placeholder="Select a purchase first"
                      readOnly
                      className="h-11! border-brand-300 bg-brand-50 font-semibold text-brand-700 dark:border-brand-700 dark:bg-brand-500/10 dark:text-brand-300"
                    />
                  </div>
                  <div className={invoiceFieldWrap}>
                    <Label htmlFor="settle-amount">Amount</Label>
                    <Input
                      id="settle-amount"
                      type="number"
                      min="0"
                      max={
                        selectedSettlementOutstanding != null
                          ? String(selectedSettlementOutstanding)
                          : undefined
                      }
                      step={0.01}
                      value={settlementAmount}
                      onChange={(e) => setSettlementAmount(e.target.value)}
                      placeholder="0"
                    />
                  </div>
                  <div className={invoiceFieldWrap}>
                    <Label htmlFor="settle-method">Method</Label>
                    <select
                      id="settle-method"
                      value={settlementMethod}
                      onChange={(e) => setSettlementMethod(e.target.value)}
                      className={invoiceSelectClass}
                    >
                      {settlementMethods.map((m) => (
                        <option key={m} value={m}>
                          {formatPaymentMethodCode(m)}
                        </option>
                      ))}
                    </select>
                  </div>
                  {settlementMethod === 'CASH' ? (
                    <div className={invoiceFieldWrap}>
                      <Label htmlFor="settle-register">
                        Register <span className="text-red-500">*</span>
                      </Label>
                      <select
                        id="settle-register"
                        value={settlementRegisterId}
                        onChange={(e) =>
                          setSettlementRegisterId(e.target.value)
                        }
                        className={invoiceSelectClass}
                        required
                      >
                        <option value="">Select register</option>
                        {registers.map((r) => (
                          // Cash can only be paid from an open register.
                          <option
                            key={r.id}
                            value={r.id}
                            disabled={!r.occupiedBySessionId}
                          >
                            {r.name}{' '}
                            {r.occupiedBySessionId ? '(In Use)' : '(Closed)'}
                          </option>
                        ))}
                      </select>
                    </div>
                  ) : null}
                  <div className={`${invoiceFieldWrap} sm:col-span-2`}>
                    <Label htmlFor="settle-note">Note</Label>
                    <Input
                      id="settle-note"
                      type="text"
                      value={settlementNote}
                      onChange={(e) => setSettlementNote(e.target.value)}
                      placeholder="Optional"
                    />
                  </div>
                </div>
              </div>

              <div className="overflow-hidden rounded-xl border border-gray-200 dark:border-gray-800">
                <div className="border-b border-gray-200 px-4 py-3 dark:border-gray-800">
                  <h2 className="text-sm font-semibold text-gray-800 dark:text-white/90">
                    Pending settlements
                  </h2>
                  <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
                    Select Settle to load a purchase into the form above.
                  </p>
                </div>
                <div className="p-4">
                  <AdminTableFrame>
                    <Table className="divide-y divide-gray-200 dark:divide-gray-700">
                      <TableHeader>
                        <TableRow className="text-left text-xs uppercase tracking-wider text-gray-500 dark:text-gray-400">
                          <TableCell isHeader className="px-3 py-3">
                            Date
                          </TableCell>
                          <TableCell isHeader className="px-3 py-3">
                            Ref
                          </TableCell>
                          <TableCell isHeader className="px-3 py-3">
                            Supplier
                          </TableCell>
                          <TableCell isHeader className="px-3 py-3 text-right">
                            Outstanding
                          </TableCell>
                          <TableCell isHeader className="px-3 py-3 text-right">
                            Action
                          </TableCell>
                        </TableRow>
                      </TableHeader>
                      <TableBody className="divide-y divide-gray-100 dark:divide-gray-800">
                        {settlementOptions.length === 0 ? (
                          <TableRow>
                            <TableCell
                              colSpan={5}
                              className="px-3 py-8 text-sm text-gray-500 dark:text-gray-400"
                            >
                              No pending credit settlements.
                            </TableCell>
                          </TableRow>
                        ) : (
                          settlementListPaged.slice.map((row) => {
                            const r = row as Record<string, unknown>;
                            const outstanding =
                              getPurchaseOutstandingAmount(r) ?? 0;
                            const isSelected = row.id === settlementPurchaseId;
                            return (
                              <TableRow
                                key={row.id}
                                className={
                                  isSelected
                                    ? 'bg-brand-50 dark:bg-brand-500/10'
                                    : 'bg-white dark:bg-transparent'
                                }
                              >
                                <TableCell className="px-3 py-3 text-sm text-gray-800 dark:text-gray-100">
                                  {formatDateForDisplay(
                                    getField(r, [
                                      'receiveDate',
                                      'receive_date',
                                      'createdAt',
                                      'created_at',
                                    ]),
                                  )}
                                </TableCell>
                                <TableCell className="px-3 py-3 text-sm text-gray-600 dark:text-gray-300">
                                  {getField(r, [
                                    'refNo',
                                    'ref_no',
                                    'reference',
                                  ])}
                                </TableCell>
                                <TableCell className="px-3 py-3 text-sm text-gray-600 dark:text-gray-300">
                                  {resolveSupplierDisplay(r, supplierNameById)}
                                </TableCell>
                                <TableCell className="px-3 py-3 text-right text-sm font-semibold text-error-600 dark:text-error-400">
                                  {formatMoney(outstanding)}
                                </TableCell>
                                <TableCell className="px-3 py-3 text-right">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      loadSettlementIntoForm(row.id)
                                    }
                                    className={`rounded-md border px-2.5 py-1 text-xs ${
                                      isSelected
                                        ? 'border-brand-400 bg-brand-500 text-white dark:border-brand-500'
                                        : 'border-gray-300 text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800'
                                    }`}
                                  >
                                    {isSelected ? 'Selected' : 'Settle'}
                                  </button>
                                </TableCell>
                              </TableRow>
                            );
                          })
                        )}
                      </TableBody>
                    </Table>
                  </AdminTableFrame>
                  {settlementOptions.length > 0 ? (
                    <ClientTablePagination
                      page={settlementListPaged.safePage}
                      totalPages={settlementListPaged.totalPages}
                      totalItems={settlementListPaged.total}
                      pageSize={settlementListPageSize}
                      rangeFrom={settlementListPaged.rangeFrom}
                      rangeTo={settlementListPaged.rangeTo}
                      onPageChange={setSettlementListPage}
                      onPageSizeChange={(size) => {
                        setSettlementListPageSize(size);
                        setSettlementListPage(1);
                      }}
                    />
                  ) : null}
                </div>
              </div>
            </>
          )}
        </form>
      ) : null}
    </section>
  );
}
