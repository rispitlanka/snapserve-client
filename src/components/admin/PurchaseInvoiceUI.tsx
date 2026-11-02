'use client';

import FlatpickrDateInput from '@/components/form/FlatpickrDateInput';
import {
  statusToggleButtonClass,
  statusToggleButtonKnobClass,
} from '@/components/common/StatusToggleControl';
import Input from '@/components/form/input/InputField';
import Label from '@/components/form/Label';
import Button from '@/components/ui/button/Button';
import { Modal } from '@/components/ui/modal';
import {
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { formatMoney, formatPaymentMethodCode } from '@/lib/format';
import type {
  InventoryBrand,
  InventoryCategory,
  InventoryItem,
  InventorySubCategory,
} from '@/lib/inventory';
import { FC, useCallback, useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';

const PAYMENT_METHODS = ['CASH', 'CREDIT'] as const;

function getTodayDateString(): string {
  const today = new Date();
  const y = today.getFullYear();
  const m = String(today.getMonth() + 1).padStart(2, '0');
  const d = String(today.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function normalizeReferenceNo(value: string): string {
  return value.trim().toLowerCase();
}

const selectClass =
  'h-11 w-full rounded-lg border border-gray-300 bg-transparent px-4 py-2.5 text-sm text-gray-800 shadow-theme-xs focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90';

interface LineItem {
  id: string;
  item_name: string;
  quantity: number;
  unit_price: number;
  total: number;
}

export interface PurchaseHeaderForm {
  supplier: string;
  invoice_date: string;
  credit_due_date: string;
  reference_no: string;
  payment_method: string;
  notes: string;
  registerId?: string;
}

function normalizeReceiveDate(value: string): string {
  const trimmed = value.trim();
  const today = getTodayDateString();
  if (!trimmed) return today;
  return trimmed > today ? today : trimmed;
}

function isReceiveDateValid(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return false;
  return trimmed <= getTodayDateString();
}

export interface PurchaseInvoiceSubmitPayload {
  purchase_details: PurchaseHeaderForm;
  line_items: LineItem[];
  subtotal: number;
}

interface PurchaseInvoiceUIProps {
  suppliers: Array<{ id: string; name: string }>;
  registers: Array<{
    id: string;
    name: string;
    isActive?: boolean;
    occupiedBySessionId?: string | null;
  }>;
  inventoryItems: InventoryItem[];
  inventoryCategories: InventoryCategory[];
  inventorySubCategories: InventorySubCategory[];
  inventoryBrands: InventoryBrand[];
  onSubmit: (data: PurchaseInvoiceSubmitPayload) => Promise<void>;
  onCreateInventoryItem: (payload: {
    sku: string;
    name: string;
    categoryId: string;
    subCategoryId?: string;
    brandId?: string;
    unit: string;
    alertEnabled?: boolean;
    minStock?: number;
    expiryDate?: string;
  }) => Promise<void>;
  isLoading?: boolean;
  initialData?: PurchaseInvoiceSubmitPayload | null;
  onDraftChange?: (data: PurchaseInvoiceSubmitPayload) => void;
  existingReferenceNos?: string[];
  /** Most recent existing purchase reference/invoice number (suggestion hint). */
  lastReferenceNo?: string;
}

const PurchaseInvoiceUI: FC<PurchaseInvoiceUIProps> = ({
  suppliers,
  registers = [],
  inventoryItems,
  inventoryCategories,
  inventorySubCategories,
  inventoryBrands,
  onSubmit,
  onCreateInventoryItem,
  isLoading = false,
  initialData = null,
  onDraftChange,
  existingReferenceNos = [],
  lastReferenceNo = '',
}) => {
  const todayDate = getTodayDateString();
  const [isCreateItemModalOpen, setIsCreateItemModalOpen] = useState(false);
  const [isCreatingInventoryItem, setIsCreatingInventoryItem] = useState(false);
  const [isItemSuggestionsOpen, setIsItemSuggestionsOpen] = useState(false);

  const [purchaseDetails, setPurchaseDetails] = useState<PurchaseHeaderForm>({
    supplier: '',
    invoice_date: todayDate,
    credit_due_date: '',
    reference_no: '',
    payment_method: 'CASH',
    notes: '',
    registerId: '',
  });

  const [lineItems, setLineItems] = useState<LineItem[]>([]);

  const [currentLineItem, setCurrentLineItem] = useState({
    item_name: '',
    quantity: '',
    unit_price: '',
  });
  const [createItemForm, setCreateItemForm] = useState({
    sku: '',
    name: '',
    categoryId: '',
    subCategoryId: '',
    brandId: '',
    unit: 'PCS',
    alertEnabled: false,
    minStock: '',
    expiryDate: '',
  });

  const [purchaseDetailsCompleted, setPurchaseDetailsCompleted] =
    useState(false);
  const normalizedInventoryNames = useMemo(
    () =>
      new Set(
        inventoryItems
          .map((item) => item.name.trim().toLowerCase())
          .filter(Boolean),
      ),
    [inventoryItems],
  );
  const isCurrentItemKnown = useMemo(
    () =>
      normalizedInventoryNames.has(
        currentLineItem.item_name.trim().toLowerCase(),
      ),
    [currentLineItem.item_name, normalizedInventoryNames],
  );
  const filteredCreateSubCategories = useMemo(() => {
    if (!createItemForm.categoryId) return inventorySubCategories;
    return inventorySubCategories.filter(
      (item) => item.categoryId === createItemForm.categoryId,
    );
  }, [createItemForm.categoryId, inventorySubCategories]);
  const filteredInventorySuggestions = useMemo(() => {
    const query = currentLineItem.item_name.trim().toLowerCase();
    if (!query) return [];
    return inventoryItems
      .filter((item) => {
        const searchable = [item.name, item.sku || ''].join(' ').toLowerCase();
        return searchable.includes(query);
      })
      .slice(0, 6);
  }, [currentLineItem.item_name, inventoryItems]);

  const existingReferenceNoSet = useMemo(
    () =>
      new Set(existingReferenceNos.map(normalizeReferenceNo).filter(Boolean)),
    [existingReferenceNos],
  );

  const isReferenceNoDuplicate = useMemo(() => {
    const normalized = normalizeReferenceNo(purchaseDetails.reference_no);
    return Boolean(normalized) && existingReferenceNoSet.has(normalized);
  }, [purchaseDetails.reference_no, existingReferenceNoSet]);

  const isPurchaseDetailsValid = useMemo(
    () =>
      Boolean(purchaseDetails.supplier.trim()) &&
      Boolean(purchaseDetails.reference_no.trim()) &&
      !isReferenceNoDuplicate &&
      isReceiveDateValid(purchaseDetails.invoice_date) &&
      Boolean(purchaseDetails.payment_method.trim()) &&
      (purchaseDetails.payment_method.trim() !== 'CASH' ||
        Boolean(purchaseDetails.registerId)) &&
      (purchaseDetails.payment_method.trim().toUpperCase() !== 'CREDIT' ||
        Boolean(purchaseDetails.credit_due_date.trim())),
    [purchaseDetails, isReferenceNoDuplicate],
  );

  const isLineItemValid = useMemo(() => {
    const qty = Number(currentLineItem.quantity);
    const price = Number(currentLineItem.unit_price);
    return (
      currentLineItem.item_name.trim() !== '' &&
      Number.isFinite(qty) &&
      qty > 0 &&
      Number.isFinite(price) &&
      price >= 0
    );
  }, [currentLineItem]);

  const lineItemTotal = useMemo(() => {
    const qty = Number(currentLineItem.quantity);
    const price = Number(currentLineItem.unit_price);
    if (!Number.isFinite(qty) || !Number.isFinite(price)) return 0;
    return qty * price;
  }, [currentLineItem.quantity, currentLineItem.unit_price]);

  const subtotal = useMemo(
    () => lineItems.reduce((sum, item) => sum + item.total, 0),
    [lineItems],
  );

  const handleCompletePurchaseDetails = useCallback(() => {
    if (isReferenceNoDuplicate) {
      toast.error('This reference number is already used by another purchase.');
      return;
    }
    if (!isPurchaseDetailsValid) {
      if (!isReceiveDateValid(purchaseDetails.invoice_date)) {
        toast.error('Receive date cannot be in the future.');
        return;
      }
      if (
        purchaseDetails.payment_method === 'CASH' &&
        !purchaseDetails.registerId
      ) {
        toast.error('A register must be selected when payment method is Cash.');
        return;
      }
      toast.error(
        'Please fill in supplier, reference number, receive date, and payment method.',
      );
      return;
    }
    setPurchaseDetailsCompleted(true);
    toast.success(
      lineItems.length > 0
        ? 'Purchase details updated.'
        : 'Purchase details saved. You can add line items.',
    );
  }, [
    isPurchaseDetailsValid,
    isReferenceNoDuplicate,
    lineItems.length,
    purchaseDetails.invoice_date,
    purchaseDetails.payment_method,
    purchaseDetails.registerId,
  ]);

  const handleAddLineItem = useCallback(() => {
    if (!isLineItemValid) {
      toast.error('Enter item name, quantity, and unit price.');
      return;
    }

    if (!isCurrentItemKnown) {
      toast.error('This item is not in inventory yet. Add it first.');
      return;
    }

    const qty = Number(currentLineItem.quantity);
    const price = Number(currentLineItem.unit_price);
    const total = qty * price;

    const newItem: LineItem = {
      id: `line-${Date.now()}-${Math.random().toString(36).slice(2)}`,
      item_name: currentLineItem.item_name.trim(),
      quantity: qty,
      unit_price: price,
      total,
    };

    setLineItems((prev) => [...prev, newItem]);
    setCurrentLineItem({ item_name: '', quantity: '', unit_price: '' });
    toast.success('Line added.');
  }, [currentLineItem, isCurrentItemKnown, isLineItemValid]);

  const handleRemoveLineItem = useCallback((id: string) => {
    setLineItems((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const handleSubmitPurchase = useCallback(async () => {
    if (lineItems.length === 0) {
      toast.error('Add at least one line item.');
      return;
    }

    if (isReferenceNoDuplicate) {
      toast.error('This reference number is already used by another purchase.');
      return;
    }

    try {
      await onSubmit({
        purchase_details: purchaseDetails,
        line_items: lineItems,
        subtotal,
      });
      setPurchaseDetails({
        supplier: '',
        invoice_date: getTodayDateString(),
        credit_due_date: '',
        reference_no: '',
        payment_method: 'CASH',
        notes: '',
        registerId: '',
      });
      setLineItems([]);
      setCurrentLineItem({ item_name: '', quantity: '', unit_price: '' });
      setPurchaseDetailsCompleted(false);
    } catch {
      // Parent shows toast
    }
  }, [isReferenceNoDuplicate, lineItems, purchaseDetails, subtotal, onSubmit]);

  const handleEditPurchaseDetails = useCallback(() => {
    setPurchaseDetailsCompleted(false);
  }, []);

  const openCreateInventoryItemModal = useCallback(() => {
    const prefilledName = currentLineItem.item_name.trim();
    setIsItemSuggestionsOpen(false);
    setCreateItemForm({
      sku: '',
      name: prefilledName,
      categoryId: '',
      subCategoryId: '',
      brandId: '',
      unit: 'PCS',
      alertEnabled: false,
      minStock: '',
      expiryDate: '',
    });
    setIsCreateItemModalOpen(true);
  }, [currentLineItem.item_name]);

  const closeCreateInventoryItemModal = useCallback(() => {
    if (isCreatingInventoryItem) return;
    setIsCreateItemModalOpen(false);
  }, [isCreatingInventoryItem]);

  const handleCreateInventoryItem = useCallback(async () => {
    const trimmedSku = createItemForm.sku.trim();
    const trimmedName = createItemForm.name.trim();
    const trimmedMinStock = createItemForm.minStock.trim();
    const trimmedExpiryDate = createItemForm.expiryDate.trim();

    if (!trimmedSku) {
      toast.error('Inventory item SKU is required.');
      return;
    }
    if (!trimmedName) {
      toast.error('Inventory item name is required.');
      return;
    }
    if (!createItemForm.categoryId) {
      toast.error('Category is required.');
      return;
    }

    let normalizedMinStock: number | null = null;
    if (trimmedMinStock) {
      const parsedMinStock = Number.parseFloat(trimmedMinStock);
      if (!Number.isFinite(parsedMinStock) || parsedMinStock < 0) {
        toast.error(
          'Minimum stock must be a valid number greater than or equal to 0.',
        );
        return;
      }
      normalizedMinStock = parsedMinStock;
    }

    if (createItemForm.alertEnabled && normalizedMinStock === null) {
      toast.error('Please set minimum stock when low-stock alert is enabled.');
      return;
    }

    setIsCreatingInventoryItem(true);
    try {
      await onCreateInventoryItem({
        sku: trimmedSku,
        name: trimmedName,
        categoryId: createItemForm.categoryId,
        ...(createItemForm.subCategoryId
          ? { subCategoryId: createItemForm.subCategoryId }
          : {}),
        ...(createItemForm.brandId ? { brandId: createItemForm.brandId } : {}),
        unit: createItemForm.unit,
        alertEnabled: createItemForm.alertEnabled,
        ...(normalizedMinStock !== null
          ? { minStock: normalizedMinStock }
          : {}),
        ...(trimmedExpiryDate ? { expiryDate: trimmedExpiryDate } : {}),
      });
      setCurrentLineItem((prev) => ({ ...prev, item_name: trimmedName }));
      setIsCreateItemModalOpen(false);
      toast.success('Inventory item added. You can continue this purchase.');
    } catch {
      // Parent shows toast.
    } finally {
      setIsCreatingInventoryItem(false);
    }
  }, [createItemForm, onCreateInventoryItem]);

  const supplierName =
    suppliers.find((s) => s.id === purchaseDetails.supplier)?.name ?? '—';

  useEffect(() => {
    if (!onDraftChange) return;
    onDraftChange({
      purchase_details: purchaseDetails,
      line_items: lineItems,
      subtotal,
    });
  }, [onDraftChange, purchaseDetails, lineItems, subtotal]);

  useEffect(() => {
    if (!initialData) return;

    const nextHeader: PurchaseHeaderForm = {
      supplier: initialData.purchase_details.supplier ?? '',
      invoice_date: normalizeReceiveDate(
        initialData.purchase_details.invoice_date ?? '',
      ),
      credit_due_date: initialData.purchase_details.credit_due_date ?? '',
      reference_no: initialData.purchase_details.reference_no ?? '',
      payment_method: initialData.purchase_details.payment_method ?? 'CASH',
      notes: initialData.purchase_details.notes ?? '',
      registerId: initialData.purchase_details.registerId ?? '',
    };

    const nextLines: LineItem[] = (initialData.line_items ?? []).map(
      (line, index) => ({
        id: line.id || `restored-line-${index + 1}`,
        item_name: line.item_name,
        quantity: line.quantity,
        unit_price: line.unit_price,
        total: line.total,
      }),
    );

    const nextHeaderIsValid =
      Boolean(nextHeader.supplier.trim()) &&
      Boolean(nextHeader.invoice_date.trim()) &&
      Boolean(nextHeader.reference_no.trim()) &&
      Boolean(nextHeader.payment_method.trim()) &&
      (nextHeader.payment_method.trim() !== 'CASH' ||
        Boolean(nextHeader.registerId)) &&
      (nextHeader.payment_method.trim().toUpperCase() !== 'CREDIT' ||
        Boolean(nextHeader.credit_due_date.trim()));

    // Schedule state updates asynchronously so they don't run synchronously inside effect.
    Promise.resolve().then(() => {
      setPurchaseDetails(nextHeader);
      setLineItems(nextLines);
      setCurrentLineItem({ item_name: '', quantity: '', unit_price: '' });
      setPurchaseDetailsCompleted(nextLines.length > 0 || nextHeaderIsValid);
    });
  }, [initialData]);

  return (
    <div className="w-full space-y-6 rounded-xl border border-gray-200 bg-white p-6 dark:border-gray-800 dark:bg-white/3">
      {/* Step 1 — Purchase details (supplier first, then rest) */}
      <div className="space-y-3 rounded-xl border border-gray-200 bg-gray-50/80 p-4 dark:border-gray-800 dark:bg-gray-900/20">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-gray-900 dark:text-white/90">
            Purchase details
          </h2>
          {purchaseDetailsCompleted ? (
            <Button
              type="button"
              onClick={handleEditPurchaseDetails}
              size="sm"
              variant="outline"
            >
              Edit header
            </Button>
          ) : null}
        </div>

        {!purchaseDetailsCompleted ? (
          <div className="space-y-4">
            <div className="space-y-4 border-t border-gray-200 pt-4 dark:border-gray-800">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="invoice-supplier">
                    Supplier <span className="text-red-500">*</span>
                  </Label>
                  <select
                    id="invoice-supplier"
                    value={purchaseDetails.supplier}
                    onChange={(e) =>
                      setPurchaseDetails((prev) => ({
                        ...prev,
                        supplier: e.target.value,
                      }))
                    }
                    className={selectClass}
                  >
                    <option value="">Select supplier</option>
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="invoice-ref">
                    Reference no. <span className="text-red-500">*</span>
                  </Label>
                  <Input
                    id="invoice-ref"
                    type="text"
                    placeholder="e.g. INV-2024-001"
                    value={purchaseDetails.reference_no}
                    onChange={(e) =>
                      setPurchaseDetails((prev) => ({
                        ...prev,
                        reference_no: e.target.value,
                      }))
                    }
                  />
                  {lastReferenceNo ? (
                    <p className="text-sm text-gray-500 dark:text-gray-400">
                      Last invoice:{' '}
                      <span className="font-semibold text-gray-700 dark:text-gray-200">
                        {lastReferenceNo}
                      </span>
                    </p>
                  ) : null}
                  {isReferenceNoDuplicate ? (
                    <p className="text-sm text-red-600 dark:text-red-400">
                      This reference number is already used by another purchase.
                    </p>
                  ) : null}
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="invoice-receive-date">
                    Receive date <span className="text-red-500">*</span>
                  </Label>
                  <FlatpickrDateInput
                    label="Receive date"
                    hideLabel
                    value={purchaseDetails.invoice_date}
                    maxDate={todayDate}
                    onChange={(dateStr) =>
                      setPurchaseDetails((prev) => ({
                        ...prev,
                        invoice_date: dateStr,
                      }))
                    }
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="invoice-pay">
                    Payment method <span className="text-red-500">*</span>
                  </Label>
                  <select
                    id="invoice-pay"
                    value={purchaseDetails.payment_method}
                    onChange={(e) =>
                      setPurchaseDetails((prev) => ({
                        ...prev,
                        payment_method: e.target.value,
                        credit_due_date:
                          e.target.value.toUpperCase() === 'CREDIT'
                            ? prev.credit_due_date
                            : '',
                      }))
                    }
                    className={selectClass}
                  >
                    {PAYMENT_METHODS.map((m) => (
                      <option key={m} value={m}>
                        {m === 'CASH' ? 'Cash' : 'Credit'}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="invoice-notes">Note</Label>
                  <Input
                    id="invoice-notes"
                    type="text"
                    value={purchaseDetails.notes}
                    onChange={(e) =>
                      setPurchaseDetails((prev) => ({
                        ...prev,
                        notes: e.target.value,
                      }))
                    }
                    placeholder="Optional note"
                  />
                </div>
                {purchaseDetails.payment_method === 'CASH' ? (
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="invoice-register">
                      Register <span className="text-red-500">*</span>
                    </Label>
                    <select
                      id="invoice-register"
                      value={purchaseDetails.registerId}
                      onChange={(e) =>
                        setPurchaseDetails((prev) => ({
                          ...prev,
                          registerId: e.target.value,
                        }))
                      }
                      className={selectClass}
                    >
                      <option value="">Select register</option>
                      {registers
                        .filter((r) => r.isActive !== false)
                        .map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.name}{' '}
                            {r.occupiedBySessionId ? '(In Use)' : '(Closed)'}
                          </option>
                        ))}
                    </select>
                  </div>
                ) : null}
                {purchaseDetails.payment_method.toUpperCase() === 'CREDIT' ? (
                  <div className="flex flex-col gap-1.5">
                    <Label>
                      Due date <span className="text-red-500">*</span>
                    </Label>
                    <FlatpickrDateInput
                      label="Due date"
                      hideLabel
                      value={purchaseDetails.credit_due_date}
                      minDate={todayDate}
                      onChange={(dateStr) =>
                        setPurchaseDetails((prev) => ({
                          ...prev,
                          credit_due_date: dateStr,
                        }))
                      }
                    />
                  </div>
                ) : null}
              </div>
              <div className="flex justify-end pt-1">
                <Button
                  type="button"
                  onClick={handleCompletePurchaseDetails}
                  disabled={!isPurchaseDetailsValid}
                  size="sm"
                >
                  Save &amp; continue to line items
                </Button>
              </div>
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900/40">
            <table className="min-w-160 w-full text-left text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-gray-200 bg-gray-100 text-gray-600 dark:border-gray-700 dark:bg-gray-900/80 dark:text-gray-400">
                  <th className="whitespace-nowrap px-3 py-2 font-medium">
                    Supplier
                  </th>
                  <th className="whitespace-nowrap px-3 py-2 font-medium">
                    Reference
                  </th>
                  <th className="whitespace-nowrap px-3 py-2 font-medium">
                    Receive date
                  </th>
                  <th className="whitespace-nowrap px-3 py-2 font-medium">
                    Payment
                  </th>
                  {purchaseDetails.payment_method.toUpperCase() === 'CREDIT' ? (
                    <th className="whitespace-nowrap px-3 py-2 font-medium">
                      Due date
                    </th>
                  ) : null}
                  <th className="min-w-24 px-3 py-2 font-medium">Note</th>
                </tr>
              </thead>
              <tbody>
                <tr className="text-gray-900 dark:text-white/90">
                  <td
                    className="max-w-40 truncate px-3 py-2 font-medium"
                    title={supplierName}
                  >
                    {supplierName}
                  </td>
                  <td
                    className="max-w-32 truncate px-3 py-2"
                    title={purchaseDetails.reference_no}
                  >
                    {purchaseDetails.reference_no}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 tabular-nums">
                    {purchaseDetails.invoice_date}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2">
                    {formatPaymentMethodCode(purchaseDetails.payment_method)}
                  </td>
                  {purchaseDetails.payment_method.toUpperCase() === 'CREDIT' ? (
                    <td className="whitespace-nowrap px-3 py-2 tabular-nums">
                      {purchaseDetails.credit_due_date.trim()
                        ? purchaseDetails.credit_due_date
                        : '—'}
                    </td>
                  ) : null}
                  <td
                    className="max-w-48 truncate px-3 py-2 text-gray-600 dark:text-gray-400"
                    title={purchaseDetails.notes || undefined}
                  >
                    {purchaseDetails.notes.trim() ? purchaseDetails.notes : '—'}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* After header is locked: line items table first, then add form, then actions */}
      {purchaseDetailsCompleted ? (
        <div className="space-y-4 rounded-xl border border-gray-200 p-4 dark:border-gray-800">
          <h2 className="text-sm font-semibold text-gray-900 dark:text-white/90">
            Line items
          </h2>

          <div className="overflow-x-auto rounded-lg border border-gray-200 dark:border-gray-800">
            <Table>
              <TableHeader className="bg-gray-50 dark:bg-gray-900/60">
                <TableRow className="text-left text-xs uppercase tracking-wider text-gray-500 dark:text-gray-400">
                  <TableCell isHeader className="px-3 py-2">
                    Item
                  </TableCell>
                  <TableCell isHeader className="px-3 py-2 text-right">
                    Qty
                  </TableCell>
                  <TableCell isHeader className="px-3 py-2 text-right">
                    Unit price
                  </TableCell>
                  <TableCell isHeader className="px-3 py-2 text-right">
                    Total
                  </TableCell>
                  <TableCell isHeader className="px-3 py-2 text-center">
                    Action
                  </TableCell>
                </TableRow>
              </TableHeader>
              <TableBody className="divide-y divide-gray-100 dark:divide-gray-800">
                {lineItems.length === 0 ? (
                  <TableRow>
                    <td
                      colSpan={5}
                      className="px-3 py-8 text-center text-sm text-gray-500 dark:text-gray-400"
                    >
                      No line items yet. Use the form below to add rows.
                    </td>
                  </TableRow>
                ) : (
                  lineItems.map((item) => (
                    <TableRow key={item.id}>
                      <TableCell className="px-3 py-2 text-sm text-gray-900 dark:text-white/90">
                        {item.item_name}
                      </TableCell>
                      <TableCell className="px-3 py-2 text-right text-sm tabular-nums text-gray-700 dark:text-gray-300">
                        {item.quantity.toLocaleString(undefined, {
                          maximumFractionDigits: 3,
                        })}
                      </TableCell>
                      <TableCell className="px-3 py-2 text-right text-sm tabular-nums text-gray-700 dark:text-gray-300">
                        {formatMoney(item.unit_price)}
                      </TableCell>
                      <TableCell className="px-3 py-2 text-right text-sm font-medium tabular-nums text-gray-900 dark:text-white/90">
                        {formatMoney(item.total)}
                      </TableCell>
                      <TableCell className="px-3 py-2 text-center">
                        <Button
                          type="button"
                          onClick={() => handleRemoveLineItem(item.id)}
                          size="sm"
                          variant="outline"
                          className="text-error-600 ring-error-200 hover:bg-error-50 dark:text-error-400 dark:hover:bg-error-500/10"
                        >
                          Remove
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>

          <div className="border-t border-gray-200 pt-4 dark:border-gray-800">
            <h3 className="mb-3 text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
              Add line
            </h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-12 sm:items-end">
              <div className="sm:col-span-5">
                <Label htmlFor="line-item-name">
                  Item <span className="text-red-500">*</span>
                </Label>
                <div className="relative">
                  <input
                    id="line-item-name"
                    type="text"
                    placeholder="Search inventory item"
                    value={currentLineItem.item_name}
                    onFocus={() => setIsItemSuggestionsOpen(true)}
                    onBlur={() => {
                      window.setTimeout(
                        () => setIsItemSuggestionsOpen(false),
                        120,
                      );
                    }}
                    onChange={(e) => {
                      setCurrentLineItem((prev) => ({
                        ...prev,
                        item_name: e.target.value,
                      }));
                      setIsItemSuggestionsOpen(true);
                    }}
                    className="h-11 w-full rounded-lg border border-gray-300 bg-transparent px-4 py-2.5 text-sm text-gray-800 shadow-theme-xs placeholder:text-gray-400 focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90 dark:placeholder:text-white/30 dark:focus:border-brand-800"
                  />
                  {isItemSuggestionsOpen && currentLineItem.item_name.trim() ? (
                    <div className="absolute z-30 mt-2 w-full overflow-hidden rounded-xl border border-gray-200 bg-white shadow-lg dark:border-gray-700 dark:bg-gray-900">
                      {filteredInventorySuggestions.length > 0 ? (
                        <div className="max-h-64 overflow-y-auto py-1">
                          {filteredInventorySuggestions.map((item) => (
                            <button
                              key={item.id}
                              type="button"
                              className="flex w-full items-center justify-between px-3 py-2 text-left text-sm text-gray-700 hover:bg-gray-50 dark:text-gray-200 dark:hover:bg-gray-800"
                              onMouseDown={(event) => {
                                event.preventDefault();
                                setCurrentLineItem((prev) => ({
                                  ...prev,
                                  item_name: item.name,
                                }));
                                setIsItemSuggestionsOpen(false);
                              }}
                            >
                              <span className="truncate">
                                {item.sku ? `${item.sku} - ` : ''}
                                {item.name}
                              </span>
                              <span className="ml-3 shrink-0 text-xs text-gray-400">
                                {item.unit}
                              </span>
                            </button>
                          ))}
                        </div>
                      ) : (
                        <div className="px-3 py-2 text-sm text-gray-500 dark:text-gray-400">
                          No matching inventory item found.
                        </div>
                      )}
                      {!isCurrentItemKnown ? (
                        <button
                          type="button"
                          className="flex w-full items-center justify-between border-t border-gray-200 px-3 py-2 text-left text-sm font-medium text-brand-600 hover:bg-brand-50 dark:border-gray-700 dark:text-brand-400 dark:hover:bg-brand-500/10"
                          onMouseDown={(event) => {
                            event.preventDefault();
                            openCreateInventoryItemModal();
                          }}
                        >
                          <span>
                            Add &quot;{currentLineItem.item_name.trim()}&quot;
                            to inventory
                          </span>
                          <span className="text-xs text-gray-400">
                            New item
                          </span>
                        </button>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              </div>
              <div className="sm:col-span-2">
                <Label htmlFor="line-qty">
                  Qty <span className="text-red-500">*</span>
                </Label>
                <Input
                  id="line-qty"
                  type="number"
                  min="0"
                  step={0.001}
                  placeholder="0"
                  value={currentLineItem.quantity}
                  onChange={(e) =>
                    setCurrentLineItem((prev) => ({
                      ...prev,
                      quantity: e.target.value,
                    }))
                  }
                />
              </div>
              <div className="sm:col-span-2">
                <Label htmlFor="line-price">
                  Unit price <span className="text-red-500">*</span>
                </Label>
                <Input
                  id="line-price"
                  type="number"
                  min="0"
                  step={0.001}
                  placeholder="0.000"
                  value={currentLineItem.unit_price}
                  onChange={(e) =>
                    setCurrentLineItem((prev) => ({
                      ...prev,
                      unit_price: e.target.value,
                    }))
                  }
                />
              </div>
              <div className="sm:col-span-2">
                <Label>Line total</Label>
                <div className="flex h-11 items-center rounded-lg border border-gray-200 bg-gray-50 px-3 text-sm font-medium tabular-nums text-gray-800 dark:border-gray-700 dark:bg-gray-900/60 dark:text-white/90">
                  {formatMoney(lineItemTotal)}
                </div>
              </div>
              <div className="sm:col-span-1 flex sm:justify-end">
                <Button
                  type="button"
                  onClick={handleAddLineItem}
                  disabled={!isLineItemValid}
                  size="sm"
                  variant="outline"
                  className="w-full sm:w-auto"
                >
                  Add
                </Button>
              </div>
            </div>
          </div>

          {lineItems.length > 0 ? (
            <div className="flex flex-col gap-3 border-t border-gray-200 pt-4 dark:border-gray-800 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-gray-500 dark:text-gray-400">
                  Subtotal
                </p>
                <p className="mt-0.5 text-xl font-semibold tabular-nums text-gray-900 dark:text-white/90">
                  {formatMoney(subtotal)}
                </p>
              </div>
              <div className="flex flex-wrap gap-2 sm:justify-end">
                <Button
                  type="button"
                  onClick={handleEditPurchaseDetails}
                  variant="outline"
                  size="sm"
                  disabled={isLoading}
                >
                  Start over
                </Button>
                <Button
                  type="button"
                  onClick={handleSubmitPurchase}
                  size="sm"
                  disabled={isLoading}
                >
                  {isLoading ? 'Creating…' : 'Create purchase'}
                </Button>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      <Modal
        isOpen={isCreateItemModalOpen}
        onClose={closeCreateInventoryItemModal}
        className="max-w-2xl p-4 sm:p-6"
      >
        <div className="space-y-5">
          <div>
            <h3 className="text-lg font-semibold text-gray-900 dark:text-white/90">
              Add inventory item
            </h3>
            <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
              The typed name is already filled in. Add the remaining details,
              then continue the purchase.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="create-item-sku">
                SKU <span className="text-red-500">*</span>
              </Label>
              <Input
                id="create-item-sku"
                type="text"
                value={createItemForm.sku}
                onChange={(e) =>
                  setCreateItemForm((prev) => ({
                    ...prev,
                    sku: e.target.value,
                  }))
                }
                placeholder="Inventory item SKU"
                required
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="create-item-name">
                Name <span className="text-red-500">*</span>
              </Label>
              <Input
                id="create-item-name"
                type="text"
                value={createItemForm.name}
                onChange={(e) =>
                  setCreateItemForm((prev) => ({
                    ...prev,
                    name: e.target.value,
                  }))
                }
                placeholder="Inventory item name"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="create-item-category">
                Category <span className="text-red-500">*</span>
              </Label>
              <select
                id="create-item-category"
                value={createItemForm.categoryId}
                onChange={(e) =>
                  setCreateItemForm((prev) => ({
                    ...prev,
                    categoryId: e.target.value,
                    subCategoryId: '',
                  }))
                }
                className={selectClass}
              >
                <option value="">Select category</option>
                {inventoryCategories.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="create-item-sub-category">Sub-category</Label>
              <select
                id="create-item-sub-category"
                value={createItemForm.subCategoryId}
                onChange={(e) =>
                  setCreateItemForm((prev) => ({
                    ...prev,
                    subCategoryId: e.target.value,
                  }))
                }
                className={selectClass}
              >
                <option value="">Select sub-category</option>
                {filteredCreateSubCategories.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="create-item-brand">Brand</Label>
              <select
                id="create-item-brand"
                value={createItemForm.brandId}
                onChange={(e) =>
                  setCreateItemForm((prev) => ({
                    ...prev,
                    brandId: e.target.value,
                  }))
                }
                className={selectClass}
              >
                <option value="">Select brand</option>
                {inventoryBrands.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="create-item-unit">Type</Label>
              <select
                id="create-item-unit"
                value={createItemForm.unit}
                onChange={(e) =>
                  setCreateItemForm((prev) => ({
                    ...prev,
                    unit: e.target.value,
                  }))
                }
                className={selectClass}
              >
                <option value="PCS">PCS</option>
                <option value="KG">KG</option>
                <option value="L">L</option>
              </select>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="create-item-min-stock">Min stock</Label>
              <Input
                id="create-item-min-stock"
                type="text"
                inputMode="decimal"
                value={createItemForm.minStock}
                onChange={(e) =>
                  setCreateItemForm((prev) => ({
                    ...prev,
                    minStock: e.target.value,
                  }))
                }
                placeholder="Low-stock threshold"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="create-item-alert">Low-stock alert</Label>
              <button
                id="create-item-alert"
                type="button"
                role="switch"
                aria-checked={createItemForm.alertEnabled}
                onClick={() =>
                  setCreateItemForm((prev) => ({
                    ...prev,
                    alertEnabled: !prev.alertEnabled,
                  }))
                }
                className="flex h-11 w-full items-center justify-between rounded-lg border border-gray-300 px-4 text-left dark:border-gray-700"
              >
                <span className="text-sm text-gray-700 dark:text-gray-300">
                  Enable alert
                </span>
                <span
                  className={statusToggleButtonClass(
                    createItemForm.alertEnabled,
                  )}
                  aria-hidden="true"
                >
                  <span
                    className={statusToggleButtonKnobClass(
                      createItemForm.alertEnabled,
                    )}
                  />
                </span>
              </button>
            </div>
            <div className="flex flex-col gap-1.5 sm:col-span-2">
              <Label htmlFor="create-item-expiry">Expiry date</Label>
              <Input
                id="create-item-expiry"
                type="date"
                value={createItemForm.expiryDate}
                onChange={(e) =>
                  setCreateItemForm((prev) => ({
                    ...prev,
                    expiryDate: e.target.value,
                  }))
                }
              />
            </div>
          </div>

          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <Button
              type="button"
              variant="outline"
              onClick={closeCreateInventoryItemModal}
              disabled={isCreatingInventoryItem}
            >
              Cancel
            </Button>
            <Button
              type="button"
              onClick={handleCreateInventoryItem}
              disabled={isCreatingInventoryItem}
            >
              {isCreatingInventoryItem ? 'Saving...' : 'Save inventory item'}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
};

export default PurchaseInvoiceUI;
