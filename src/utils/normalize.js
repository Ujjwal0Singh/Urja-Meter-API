/**
 * Pure helper functions for cleaning up messy legacy strings into typed
 * values. Kept dependency-free and unit-testable in isolation from the
 * HTTP/cheerio layer.
 */

/** Collapse whitespace, strip &nbsp;, trim. Returns null for empty/dash-only cells. */
function cleanText(raw) {
  if (raw === null || raw === undefined) return null;
  const cleaned = String(raw)
    .replace(/\u00a0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (cleaned === '' || cleaned === '-' || cleaned === '—' || /^n\/?a$/i.test(cleaned)) {
    return null;
  }
  return cleaned;
}

/**
 * Turn a numeric-looking string like "1,245.50 kWh" into { value: 1245.5, unit: "kWh" }.
 * Returns { value: null, unit: null } if nothing numeric is found.
 */
function parseNumericWithUnit(raw) {
  const cleaned = cleanText(raw);
  if (cleaned === null) return { value: null, unit: null };

  const match = cleaned.match(/^(-?[\d,]+(?:\.\d+)?)\s*(.*)$/);
  if (!match) return { value: null, unit: null };

  const numeric = Number(match[1].replace(/,/g, ''));
  const unit = match[2] ? match[2].trim() || null : null;

  return { value: Number.isFinite(numeric) ? numeric : null, unit };
}

/** Shortcut when you only want the float, e.g. "124.50" -> 124.5 */
function toFloat(raw) {
  return parseNumericWithUnit(raw).value;
}

/**
 * Normalize a variety of date string shapes to ISO-8601 (UTC midnight if no
 * time component). Falls back to { iso: null, raw } if unparseable so
 * callers can decide how to surface the anomaly instead of losing data.
 */
function normalizeDate(raw) {
  const cleaned = cleanText(raw);
  if (cleaned === null) return { iso: null, raw: null };

  // Relative strings like "5 minutes ago" — leave to caller, we don't guess.
  if (/\bago\b/i.test(cleaned)) {
    return { iso: null, raw: cleaned };
  }

  // DD/MM/YYYY or DD-MM-YYYY
  const dmy = cleaned.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})(.*)$/);
  if (dmy) {
    const [, d, m, y, rest] = dmy;
    const iso = new Date(Date.UTC(Number(y), Number(m) - 1, Number(d)));
    if (!Number.isNaN(iso.getTime())) {
      return { iso: iso.toISOString(), raw: cleaned };
    }
  }

  // Anything Date.parse can already understand, e.g. "2026-07-01" or RFC formats.
  const parsed = new Date(cleaned);
  if (!Number.isNaN(parsed.getTime())) {
    return { iso: parsed.toISOString(), raw: cleaned };
  }

  return { iso: null, raw: cleaned };
}

/** Turn a free-text header label into a lookup key: "Last Reading (kWh)" -> "last reading (kwh)" */
function normalizeHeaderLabel(raw) {
  return cleanText(raw)?.toLowerCase() ?? '';
}

module.exports = {
  cleanText,
  parseNumericWithUnit,
  toFloat,
  normalizeDate,
  normalizeHeaderLabel,
};
