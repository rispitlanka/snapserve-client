import Input from '@/components/form/input/InputField';
import Button from '@/components/ui/button/Button';
import { Modal } from '@/components/ui/modal';
import { formatLkr } from '@/lib/format';
import { useMemo, useState } from 'react';
import {
  createConfigurationId,
  formatAddonSummary,
  getAddonsUnitTotal,
  getAutoSelectedVariant,
  getBaseMenuPrice,
  getConfigurationLineTotal,
  getConfigurationUnitPrice,
  getVariantAdjustment,
  getVariantById,
  resolveSelectedAddons,
  type ItemConfigurationDraft,
  type ItemConfigurationSubmit,
} from '../domain/item-configuration';
import { VAT_PERCENT } from '../state/pos.types';
import type { MenuItem } from '../types';

type UnifiedItemConfigurationModalProps = {
  isOpen: boolean;
  onClose: () => void;
  selectedMenuItem: MenuItem | null;
  selectedVariantId: string;
  editingItemLineId: string;
  editQuantity: number;
  initialAddonIds?: string[];
  initialNotes?: string;
  initialUnitPrice?: number;
  onSubmitConfigurations: (configs: ItemConfigurationSubmit[]) => void;
};

export default function UnifiedItemConfigurationModal(
  props: UnifiedItemConfigurationModalProps,
) {
  const {
    isOpen,
    onClose,
    selectedMenuItem,
    selectedVariantId,
    editingItemLineId,
    editQuantity,
    initialAddonIds,
    initialNotes,
    initialUnitPrice,
    onSubmitConfigurations,
  } = props;

  const isEditMode = Boolean(editingItemLineId);
  const [variantId, setVariantId] = useState(selectedVariantId);
  const [selectedAddonIds, setSelectedAddonIds] = useState(
    initialAddonIds ?? [],
  );
  const [quantityInput, setQuantityInput] = useState(() =>
    String(Math.max(1, Math.floor(editQuantity) || 1)),
  );
  const [notes, setNotes] = useState(initialNotes ?? '');
  const [pendingConfigs, setPendingConfigs] = useState<
    ItemConfigurationDraft[]
  >([]);
  const [unitPriceInput, setUnitPriceInput] = useState(() =>
    isEditMode && typeof initialUnitPrice === 'number' && initialUnitPrice >= 0
      ? String(initialUnitPrice)
      : '',
  );
  const [unitPriceTouched, setUnitPriceTouched] = useState(() => {
    if (
      !isEditMode ||
      typeof initialUnitPrice !== 'number' ||
      initialUnitPrice < 0
    ) {
      return false;
    }
    // Seed as touched when the cart line already has a custom price.
    return true;
  });

  const selectedVariant = useMemo(
    () => getVariantById(selectedMenuItem, variantId),
    [selectedMenuItem, variantId],
  );
  const selectedAddons = useMemo(
    () => resolveSelectedAddons(selectedMenuItem, selectedAddonIds),
    [selectedMenuItem, selectedAddonIds],
  );

  const menuAddons = selectedMenuItem?.addons ?? [];

  const catalogUnitPrice = getConfigurationUnitPrice(
    selectedMenuItem,
    selectedVariant,
    selectedAddons,
  );
  const displayedUnitPriceInput = unitPriceTouched
    ? unitPriceInput
    : String(catalogUnitPrice);
  const parsedUnitPrice = Number(displayedUnitPriceInput);
  const safeUnitPrice =
    Number.isFinite(parsedUnitPrice) && parsedUnitPrice >= 0
      ? parsedUnitPrice
      : catalogUnitPrice;
  const effectiveUnitPrice = isEditMode ? safeUnitPrice : catalogUnitPrice;
  const safeQuantity =
    quantityInput.trim() === ''
      ? 0
      : Math.max(0, Math.floor(Number(quantityInput)) || 0);
  const canSubmitQuantity = safeQuantity >= 1;
  const canConfirm =
    canSubmitQuantity || (!isEditMode && pendingConfigs.length > 0);
  const currentLineTotal = effectiveUnitPrice * safeQuantity;
  const baseMenuPrice = getBaseMenuPrice(selectedMenuItem);
  const variantAdjustment = getVariantAdjustment(
    selectedMenuItem,
    selectedVariant,
  );
  const addonsTotal = getAddonsUnitTotal(selectedAddons);
  const taxAmount = currentLineTotal * (VAT_PERCENT / 100);

  const pendingTotal = useMemo(
    () =>
      pendingConfigs.reduce((sum, config) => {
        const variant = getVariantById(selectedMenuItem, config.variantId);
        const addons = resolveSelectedAddons(selectedMenuItem, config.addonIds);
        return (
          sum +
          getConfigurationLineTotal(
            selectedMenuItem,
            variant,
            addons,
            config.quantity,
          )
        );
      }, 0),
    [pendingConfigs, selectedMenuItem],
  );

  const grandTotal = pendingTotal + currentLineTotal;

  const resetCurrentForm = () => {
    const defaultVariant = getAutoSelectedVariant(selectedMenuItem);
    setVariantId(defaultVariant?.id ?? '');
    setSelectedAddonIds([]);
    setQuantityInput('1');
    setNotes('');
  };

  const buildCurrentConfig = (): ItemConfigurationSubmit => ({
    variantId,
    addonIds: selectedAddonIds,
    quantity: Math.max(1, safeQuantity),
    notes,
    ...(isEditMode ? { unitPrice: safeUnitPrice } : {}),
  });

  const handleAddAnother = () => {
    if (!canSubmitQuantity) return;
    setPendingConfigs((prev) => [
      ...prev,
      {
        id: createConfigurationId(),
        variantId,
        addonIds: [...selectedAddonIds],
        quantity: Math.max(1, safeQuantity),
        notes,
      },
    ]);
    resetCurrentForm();
  };

  const handleRemovePending = (id: string) => {
    setPendingConfigs((prev) => prev.filter((config) => config.id !== id));
  };

  const handleConfirm = () => {
    if (isEditMode) {
      if (!canSubmitQuantity) return;
      onSubmitConfigurations([buildCurrentConfig()]);
      return;
    }

    const queued = pendingConfigs.map((c) => ({
      variantId: c.variantId,
      addonIds: c.addonIds,
      quantity: c.quantity,
      notes: c.notes,
    }));

    if (canSubmitQuantity) {
      onSubmitConfigurations([...queued, buildCurrentConfig()]);
      return;
    }

    if (queued.length > 0) {
      onSubmitConfigurations(queued);
    }
  };

  const toggleAddon = (addonId: string) => {
    setSelectedAddonIds((prev) =>
      prev.includes(addonId)
        ? prev.filter((id) => id !== addonId)
        : [...prev, addonId],
    );
  };

  const confirmLabel = isEditMode
    ? 'Update Item'
    : canSubmitQuantity
      ? pendingConfigs.length > 0
        ? `Add ${pendingConfigs.length + 1} to Order`
        : 'Add to Order'
      : pendingConfigs.length > 0
        ? `Add ${pendingConfigs.length} to Order`
        : 'Add to Order';

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      showCloseButton={false}
      className="mx-2 max-h-[calc(100dvh-2rem)] max-w-6xl overflow-hidden p-0 dark:bg-gray-900 sm:mx-4"
    >
      <div className="flex max-h-[calc(100dvh-2rem)] flex-col overflow-hidden">
        <header className="shrink-0 border-b border-gray-200 bg-white px-4 py-4 dark:border-gray-700 dark:bg-gray-900 sm:px-5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-wide text-brand-600 dark:text-brand-400">
                Customize Item
              </p>
              <h3 className="mt-1 text-xl font-semibold text-gray-800 dark:text-gray-100">
                {selectedMenuItem?.name ?? 'Item'}
              </h3>
              <p className="mt-0.5 text-sm text-gray-500 dark:text-gray-400">
                {selectedMenuItem?.category ?? ''} · Base{' '}
                {formatLkr(baseMenuPrice)}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-gray-200 text-gray-500 transition hover:bg-gray-50 dark:border-gray-700 dark:text-gray-400 dark:hover:bg-white/10"
              aria-label="Close customize item dialog"
            >
              ×
            </button>
          </div>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          <div className="grid gap-5 px-4 py-4 sm:px-5 lg:grid-cols-[7fr_3fr]">
            <div className="space-y-4">
              {(selectedMenuItem?.variants?.length ?? 0) > 0 ? (
                <section className="rounded-xl border border-gray-200 p-4 dark:border-gray-700">
                  <p className="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
                    Variant
                  </p>
                  <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
                    {(selectedMenuItem?.variants ?? []).map((variant) => {
                      const selected = variantId === variant.id;
                      return (
                        <button
                          key={variant.id}
                          type="button"
                          onClick={() => setVariantId(variant.id)}
                          className={`min-h-12 rounded-xl border px-3 py-2.5 text-left text-sm transition ${
                            selected
                              ? 'border-brand-400 bg-brand-50 text-brand-700 ring-2 ring-brand-300/60 dark:border-brand-500 dark:bg-brand-500/15 dark:text-brand-300'
                              : 'border-gray-300 bg-white text-gray-700 hover:border-brand-300 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300'
                          }`}
                        >
                          <span className="block font-medium">
                            {variant.name}
                          </span>
                          <span className="mt-0.5 block text-xs text-gray-500">
                            {formatLkr(variant.price)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </section>
              ) : null}

              {menuAddons.length > 0 ? (
                <section className="rounded-xl border border-gray-200 p-4 dark:border-gray-700">
                  <p className="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
                    Add-ons
                  </p>
                  <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
                    {menuAddons.map((addon) => {
                      const selected = selectedAddonIds.includes(addon.id);
                      return (
                        <button
                          key={addon.id}
                          type="button"
                          onClick={() => toggleAddon(addon.id)}
                          className={`min-h-12 rounded-xl border px-3 py-2.5 text-left text-sm transition ${
                            selected
                              ? 'border-brand-400 bg-brand-50 text-brand-700 ring-2 ring-brand-300/60 dark:border-brand-500 dark:bg-brand-500/15 dark:text-brand-300'
                              : 'border-gray-300 bg-white text-gray-700 hover:border-brand-300 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300'
                          }`}
                        >
                          <span className="block font-medium">
                            {addon.name}
                          </span>
                          <span className="mt-0.5 block text-xs text-gray-500">
                            {formatLkr(addon.price)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </section>
              ) : null}

              <section className="rounded-xl border border-gray-200 p-4 dark:border-gray-700">
                <p className="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
                  Notes
                </p>
                <Input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Special instructions (optional)"
                  className="mt-2 h-11!"
                />
              </section>

              {!isEditMode ? (
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11 w-full"
                  onClick={handleAddAnother}
                  disabled={!canSubmitQuantity}
                >
                  + Add another variant
                </Button>
              ) : null}
            </div>

            <aside className="space-y-4">
              <section className="rounded-xl border border-gray-200 p-4 dark:border-gray-700">
                <p className="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
                  Quantity
                </p>
                <div className="mt-3 grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setQuantityInput(String(Math.max(0, safeQuantity - 1)))
                    }
                    className="flex h-12 items-center justify-center rounded-xl border text-xl font-semibold"
                  >
                    −
                  </button>
                  <input
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    autoComplete="off"
                    value={quantityInput}
                    onChange={(e) => {
                      // Allow empty while typing; only digits are kept.
                      setQuantityInput(e.target.value.replace(/\D/g, ''));
                    }}
                    onBlur={() => {
                      // Keep empty on blur so the cashier can continue editing;
                      // submit still requires qty >= 1.
                      if (quantityInput.trim() === '') return;
                      setQuantityInput(String(safeQuantity));
                    }}
                    aria-label="Quantity"
                    className="h-12 w-full rounded-xl border border-gray-300 bg-transparent text-center text-base font-semibold tabular-nums text-gray-800 outline-none focus:border-brand-300 focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90 dark:focus:border-brand-800"
                  />
                  <button
                    type="button"
                    onClick={() => setQuantityInput(String(safeQuantity + 1))}
                    className="flex h-12 items-center justify-center rounded-xl border text-xl font-semibold"
                  >
                    +
                  </button>
                </div>
                {!canSubmitQuantity ? (
                  <p className="mt-2 text-xs text-error-500">
                    Enter a quantity of at least 1 to add this item.
                  </p>
                ) : null}
              </section>

              {isEditMode ? (
                <section className="rounded-xl border border-gray-200 p-4 dark:border-gray-700">
                  <p className="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
                    Unit price
                  </p>
                  <div className="mt-3 flex h-12 items-center gap-2 rounded-xl border border-gray-300 bg-white px-3 dark:border-gray-700 dark:bg-gray-900">
                    <span className="shrink-0 text-sm font-medium text-gray-400">
                      LKR
                    </span>
                    <input
                      type="number"
                      min={0}
                      step={0.01}
                      value={displayedUnitPriceInput}
                      onChange={(e) => {
                        setUnitPriceTouched(true);
                        setUnitPriceInput(e.target.value);
                      }}
                      aria-label="Unit price"
                      className="min-w-0 flex-1 border-0 bg-transparent text-right text-base font-semibold tabular-nums text-gray-900 outline-none focus:ring-0 dark:text-gray-100 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                    />
                  </div>
                  <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">
                    Line amount: {formatLkr(currentLineTotal)} (
                    {safeQuantity || 0} × {formatLkr(effectiveUnitPrice)})
                  </p>
                </section>
              ) : null}

              <section className="rounded-xl border border-gray-200 bg-gray-50 p-4 text-sm dark:border-gray-700 dark:bg-gray-800">
                <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
                  Price Summary
                </p>
                {isEditMode ? (
                  <div className="flex justify-between">
                    <span className="text-gray-500">Unit price</span>
                    <span>{formatLkr(effectiveUnitPrice)}</span>
                  </div>
                ) : (
                  <>
                    <div className="flex justify-between">
                      <span className="text-gray-500">Base item</span>
                      <span>{formatLkr(baseMenuPrice * safeQuantity)}</span>
                    </div>
                    {variantAdjustment > 0 ? (
                      <div className="mt-1 flex justify-between">
                        <span className="text-gray-500">Variant adj.</span>
                        <span>
                          {formatLkr(variantAdjustment * safeQuantity)}
                        </span>
                      </div>
                    ) : null}
                    {addonsTotal > 0 ? (
                      <div className="mt-1 flex justify-between">
                        <span className="text-gray-500">Add-ons</span>
                        <span>{formatLkr(addonsTotal * safeQuantity)}</span>
                      </div>
                    ) : null}
                  </>
                )}
                <div className="mt-1 flex justify-between">
                  <span className="text-gray-500">Qty</span>
                  <span>{safeQuantity || 0}</span>
                </div>
                <div className="mt-1 flex justify-between">
                  <span className="text-gray-500">Subtotal</span>
                  <span>{formatLkr(currentLineTotal)}</span>
                </div>
                {VAT_PERCENT > 0 ? (
                  <div className="mt-1 flex justify-between">
                    <span className="text-gray-500">Tax ({VAT_PERCENT}%)</span>
                    <span>{formatLkr(taxAmount)}</span>
                  </div>
                ) : null}
                <div className="mt-2 flex justify-between border-t pt-2 text-base font-bold dark:border-gray-700">
                  <span>Line total</span>
                  <span className="text-brand-600 dark:text-brand-400">
                    {formatLkr(currentLineTotal + taxAmount)}
                  </span>
                </div>
                {pendingConfigs.length > 0 ? (
                  <div className="mt-2 flex justify-between text-xs text-gray-500">
                    <span>+ {pendingConfigs.length} queued</span>
                    <span>{formatLkr(pendingTotal)}</span>
                  </div>
                ) : null}
              </section>

              <section className="rounded-xl border border-gray-200 p-4 dark:border-gray-700">
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
                  Summary
                </p>
                {pendingConfigs.length === 0 &&
                selectedAddons.length === 0 &&
                !selectedVariant ? (
                  <p className="text-sm text-gray-500">
                    Configure variant, add-ons, and quantity.
                  </p>
                ) : null}
                <ul className="max-h-40 space-y-2 overflow-y-auto text-sm">
                  {pendingConfigs.map((config) => {
                    const variant = getVariantById(
                      selectedMenuItem,
                      config.variantId,
                    );
                    const addons = resolveSelectedAddons(
                      selectedMenuItem,
                      config.addonIds,
                    );
                    const lineTotal = getConfigurationLineTotal(
                      selectedMenuItem,
                      variant,
                      addons,
                      config.quantity,
                    );
                    return (
                      <li
                        key={config.id}
                        className="rounded-lg bg-gray-50 p-2 dark:bg-gray-800"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="font-medium">
                              {variant?.name ?? 'Default'} · Qty{' '}
                              {config.quantity}
                            </p>
                            {addons.length > 0 ? (
                              <p className="text-xs text-gray-500">
                                + {formatAddonSummary(addons)}
                              </p>
                            ) : null}
                            {config.notes ? (
                              <p className="text-xs italic text-gray-500">
                                {config.notes}
                              </p>
                            ) : null}
                          </div>
                          <div className="shrink-0 text-right">
                            <p className="font-semibold">
                              {formatLkr(lineTotal)}
                            </p>
                            <button
                              type="button"
                              className="text-xs text-error-500"
                              onClick={() => handleRemovePending(config.id)}
                            >
                              Remove
                            </button>
                          </div>
                        </div>
                      </li>
                    );
                  })}
                  <li className="rounded-lg border border-brand-200 bg-brand-50/50 p-2 dark:border-brand-500/30 dark:bg-brand-500/10">
                    <p className="font-medium">
                      {selectedVariant?.name ?? 'Current'} · Qty{' '}
                      {safeQuantity || 0}
                    </p>
                    {selectedAddons.length > 0 ? (
                      <p className="text-xs text-gray-500">
                        + {formatAddonSummary(selectedAddons)}
                      </p>
                    ) : null}
                    {notes ? (
                      <p className="text-xs italic text-gray-500">{notes}</p>
                    ) : null}
                    <p className="mt-1 font-semibold text-brand-600">
                      {formatLkr(currentLineTotal)}
                    </p>
                  </li>
                </ul>
              </section>
            </aside>
          </div>
        </div>

        <footer className="shrink-0 border-t border-gray-200 bg-white px-4 py-3 dark:border-gray-700 dark:bg-gray-900 sm:px-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-xs text-gray-500 dark:text-gray-400">Total</p>
              <p className="text-lg font-bold text-brand-600 dark:text-brand-400">
                {formatLkr(grandTotal)}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:flex sm:justify-end">
              <Button
                type="button"
                variant="outline"
                className="min-h-11 w-full sm:min-w-28"
                onClick={onClose}
              >
                Cancel
              </Button>
              <Button
                type="button"
                className="min-h-11 w-full sm:min-w-36"
                onClick={handleConfirm}
                disabled={!canConfirm}
              >
                {confirmLabel}
              </Button>
            </div>
          </div>
        </footer>
      </div>
    </Modal>
  );
}
