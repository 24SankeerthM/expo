/** Normalises a stored phone number into wa.me digits (India default), or null if it can't be one. */
export function waDigits(raw: string | null | undefined): string | null {
  let d = (raw ?? "").replace(/\D/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  if (d.length === 10) d = "91" + d;
  if (d.length === 11 && d.startsWith("0")) d = "91" + d.slice(1);
  return d.length >= 11 && d.length <= 15 ? d : null;
}

/** Deep link to a WhatsApp chat. Only ever called with a number the buyer opted in to share. */
export function waLink(raw: string | null | undefined, text = ""): string | null {
  const d = waDigits(raw);
  if (!d) return null;
  return `https://wa.me/${d}${text ? `?text=${encodeURIComponent(text.slice(0, 500))}` : ""}`;
}
