const getField = (record: Record<string, unknown> | null | undefined, keys: string[], fallback = ""): string => {
  if (!record) return fallback;
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "string" && value.trim()) return value.trim();
    if (typeof value === "number" && Number.isFinite(value)) return String(value);
  }
  return fallback;
};

const resolveObject = (value: unknown): Record<string, unknown> | null => {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
};

const humanizeCodeLabel = (raw: string): string => {
  if (!raw) return "";
  const normalized = raw.trim().replace(/[_-]+/g, " ");
  if (!normalized) return "";
  return normalized
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(" ");
};

export const formatSaleStatusLabel = (row: Record<string, unknown>): string => {
  const lifecycleStatus = getField(row, ["status", "orderStatus", "order_status"], "").toUpperCase();
  const paymentStatus = getField(row, ["paymentStatus", "payment_status"], "").toUpperCase();
  const combined = [lifecycleStatus, paymentStatus].filter(Boolean).join(" ");

  if (!combined) return "—";

  // Lifecycle status has precedence over payment status.
  if (lifecycleStatus.includes("VOID") || lifecycleStatus.includes("CANCEL")) return "🚫 Void";
  if (lifecycleStatus.includes("WASTE")) return "🗑 Waste";
  if (lifecycleStatus.includes("CLOSE")) return "🔒 Closed";

  if (paymentStatus.includes("CREDIT")) return "⏳ Pending";
  if (paymentStatus.includes("PARTIAL")) return "🟡 Partial";
  if (paymentStatus.includes("PENDING") || paymentStatus.includes("DRAFT") || paymentStatus.includes("OPEN")) return "⏳ Pending";
  if (
    paymentStatus.includes("PAID") ||
    paymentStatus.includes("SETTLED") ||
    paymentStatus.includes("COMPLETE") ||
    paymentStatus.includes("SUCCESS")
  )
    return "✅ Paid";

  if (combined.includes("CREDIT")) return "⏳ Pending";
  if (combined.includes("PAID") || combined.includes("SETTLED") || combined.includes("COMPLETE") || combined.includes("SUCCESS")) return "✅ Paid";
  if (combined.includes("PENDING") || combined.includes("DRAFT") || combined.includes("OPEN")) return "⏳ Pending";

  return humanizeCodeLabel(combined);
};

export const formatPaymentMethodLabel = (order: Record<string, unknown> | null): string => {
  if (!order) return "—";

  const direct = getField(order, ["paymentMethod", "payment_method"], "");
  if (direct) return formatPaymentMethodValue(direct);

  const nested = resolveObject(order.order);
  if (nested) {
    const nestedDirect = getField(nested, ["paymentMethod", "payment_method"], "");
    if (nestedDirect) return formatPaymentMethodValue(nestedDirect);

    const payments = nested.payments;
    if (Array.isArray(payments) && payments.length > 0) {
      const first = resolveObject(payments[0]);
      if (first) {
        const nestedMethod = getField(first, ["method", "type", "paymentMethod", "payment_method"], "");
        if (nestedMethod) return formatPaymentMethodValue(nestedMethod);
      }
    }
  }

  const payments = order.payments;
  if (Array.isArray(payments) && payments.length > 0) {
    const first = resolveObject(payments[0]);
    if (first) {
      const nestedMethod = getField(first, ["method", "type", "paymentMethod", "payment_method"], "");
      if (nestedMethod) return formatPaymentMethodValue(nestedMethod);
    }
  }

  return "—";
};

const formatPaymentMethodValue = (raw: string): string => {
  const normalized = raw.trim().toLowerCase();
  if (!normalized) return "—";

  if (normalized.includes("cash")) return "💵 Cash";
  if (normalized.includes("bank") || normalized.includes("transfer") || normalized.includes("upi") || normalized.includes("neft") || normalized.includes("imps") || normalized.includes("rtgs")) {
    return "🏦 Bank";
  }
  if (normalized.includes("card") || normalized.includes("debit") || normalized.includes("credit card") || normalized.includes("visa") || normalized.includes("master") || normalized.includes("amex")) {
    return "💳 Card";
  }
  if (normalized.includes("credit") || normalized.includes("on account") || normalized.includes("due") || normalized.includes("pay later") || normalized.includes("account sale")) {
    return "🧾 Credit";
  }
  if (normalized.includes("mobile") || normalized.includes("wallet") || normalized.includes("paynow") || normalized.includes("qr")) {
    return "📱 Wallet";
  }

  return humanizeCodeLabel(raw);
};
