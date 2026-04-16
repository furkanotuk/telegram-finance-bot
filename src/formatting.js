function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

export function money(amount, currency) {
  return `${Number(amount).toLocaleString("tr-TR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })} ${currency}`;
}

export function card(title, lines, footer = "") {
  const parts = [`<b>${escapeHtml(title)}</b>`, ""];
  for (const line of lines) {
    parts.push(escapeHtml(line));
  }
  if (footer) {
    parts.push("", `<i>${escapeHtml(footer)}</i>`);
  }
  return parts.join("\n");
}

export function bullet(items) {
  return items.map((item) => `• ${item}`).join("\n");
}
