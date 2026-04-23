export function koboToCurrency(kobo: string | number | bigint, currency = "NGN") {
  const asNumber =
    typeof kobo === "bigint"
      ? Number(kobo)
      : typeof kobo === "string"
        ? Number.parseFloat(kobo)
        : kobo;
  const major = Number.isFinite(asNumber) ? asNumber / 100 : 0;

  return new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(major);
}

export function prettyDate(value?: string | null) {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleString();
}

