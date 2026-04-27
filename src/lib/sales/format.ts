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

const resolveStatusKey = (row: Record<string, unknown>): string => {
  const direct = getField(row, ["paymentStatus", "payment_status", "status", "orderStatus"], "");
  return direct.toUpperCase();
};

export const formatSaleStatusLabel = (row: Record<string, unknown>): string => {
  const raw = resolveStatusKey(row);
  if (!raw) return "—";

  if (raw.includes("VOID") || raw.includes("CANCEL")) return "🚫 Void";
  if (raw.includes("WASTE")) return "🗑 Waste";
  if (raw.includes("CLOSE")) return "🔒 Close";
  if (raw.includes("CREDIT")) return "🧾 Credit Sale";
  if (raw.includes("PAID") || raw.includes("SETTLED") || raw.includes("COMPLETE") || raw.includes("SUCCESS")) return "✅ Paid";
  if (raw.includes("PARTIAL")) return "🟡 Partial";
  if (raw.includes("PENDING") || raw.includes("DRAFT") || raw.includes("OPEN")) return "⏳ Pending";

  return humanizeCodeLabel(raw);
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
