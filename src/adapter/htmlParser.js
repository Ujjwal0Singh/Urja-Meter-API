const cheerio = require('cheerio');
const selectors = require('./selectors');
const { cleanText, toFloat, normalizeDate, normalizeHeaderLabel } = require('../utils/normalize');

/**
 * Generic "table with a header row + data rows" parser.
 * columnMap: { normalizedHeaderLabel: outputFieldName }
 * Unknown columns are kept under their raw header label so no data is lost.
 * Rows that fail to yield any recognized field are pushed to `unparsedRows`
 * instead of being silently dropped.
 */
function parseTable($, tableLikeSelector, columnMap, { idAttrs = [], idLinkSelector, idFromHrefRegex } = {}) {
  const rows = [];
  const unparsedRows = [];

  // Find header labels from the first row containing <th>, if any.
  const $table = $(tableLikeSelector).first().closest('table');
  const headerCells = $table.find('thead th, tr:first-child th').toArray();
  const headerLabels = headerCells.map((el) => normalizeHeaderLabel($(el).text()));

  $(tableLikeSelector).each((_, rowEl) => {
    const $row = $(rowEl);
    // Skip header rows themselves if the selector accidentally matched them.
    if ($row.find('th').length && !$row.find('td').length) return;

    const cells = $row.find('td').toArray();
    if (cells.length === 0) return;

    // A row with a colspan'd cell (e.g. a footer/summary/note row merged
    // across columns) doesn't map cleanly onto the header columns — treat
    // it as unparsed rather than guessing which field its text belongs to.
    const hasColspan = cells.some((c) => Number($(c).attr('colspan') || 1) > 1);
    if (hasColspan) {
      unparsedRows.push({ cells: cells.map((c) => cleanText($(c).text())) });
      return;
    }

    const record = {};
    let matchedAny = false;

    cells.forEach((cellEl, i) => {
      const label = headerLabels[i] || `column_${i}`;
      const mappedField = columnMap[label];
      const text = cleanText($(cellEl).text());
      if (mappedField) {
        record[mappedField] = text;
        matchedAny = true;
      } else {
        record[`raw_${label.replace(/\s+/g, '_') || `column_${i}`}`] = text;
      }
    });

    // Try to resolve an ID from a data attribute or a link href.
    let id = null;
    for (const attr of idAttrs) {
      const val = $row.attr(attr);
      if (val) { id = val; break; }
    }
    if (!id && idLinkSelector) {
      const href = $row.find(idLinkSelector).attr('href');
      if (href && idFromHrefRegex) {
        const m = href.match(idFromHrefRegex);
        if (m) id = m[1];
      }
    }
    if (id) record.id = id;

    if (matchedAny || id) {
      rows.push(record);
    } else {
      unparsedRows.push({ cells: cells.map((c) => cleanText($(c).text())) });
    }
  });

  return { rows, unparsedRows };
}

function parseMeterListHtml(html) {
  const $ = cheerio.load(html);
  const cfg = selectors.meterList;
  const { rows, unparsedRows } = parseTable($, cfg.rowSelector, cfg.columns, {
    idAttrs: cfg.idAttr,
    idLinkSelector: cfg.idLinkSelector,
    idFromHrefRegex: cfg.idFromHrefRegex,
  });

  const meters = rows.map((r) => ({
    id: r.id ?? r.meterId ?? null,
    meterId: r.meterId ?? r.id ?? null,
    serialNumber: r.serialNumber ?? null,
    name: r.name ?? null,
    location: r.location ?? null,
    status: r.status ?? null,
    lastReading: r.lastReading !== undefined ? toFloat(r.lastReading) : null,
    lastReadingDate: r.lastReadingDate ? normalizeDate(r.lastReadingDate) : null,
    _extra: Object.fromEntries(Object.entries(r).filter(([k]) => k.startsWith('raw_'))),
  }));

  return { meters, _meta: { source: 'html', unparsedRows } };
}

function parseMeterDetailHtml(html) {
  const $ = cheerio.load(html);
  const cfg = selectors.meterDetail;
  const detail = {};
  const unparsedRows = [];

  $(cfg.kvRowSelector).each((_, rowEl) => {
    const $row = $(rowEl);
    const key = cleanText($row.find(cfg.keySelector).first().text());
    const value = cleanText($row.find(cfg.valueSelector).first().text());
    if (!key) return;
    const normalizedKey = key
      .toLowerCase()
      .replace(/[^a-z0-9]+(.)/g, (_m, c) => c.toUpperCase())
      .replace(/[^a-zA-Z0-9]/g, '');
    if (value === null && !normalizedKey) {
      unparsedRows.push({ raw: $row.text() });
      return;
    }
    detail[normalizedKey || key] = value;
  });

  return { detail, _meta: { source: 'html', unparsedRows } };
}

function parseConsumptionHtml(html) {
  const $ = cheerio.load(html);
  const cfg = selectors.consumption;
  const { rows, unparsedRows } = parseTable($, cfg.rowSelector, cfg.columns);

  const readings = rows.map((r) => ({
    date: r.date ? normalizeDate(r.date) : null,
    reading: r.reading !== undefined ? toFloat(r.reading) : null,
    consumptionKwh: r.consumptionKwh !== undefined ? toFloat(r.consumptionKwh) : null,
    cost: r.cost !== undefined ? toFloat(r.cost) : null,
    _extra: Object.fromEntries(Object.entries(r).filter(([k]) => k.startsWith('raw_'))),
  }));

  return { readings, _meta: { source: 'html', unparsedRows } };
}

function parseHierarchyHtml(html) {
  const $ = cheerio.load(html);
  const cfg = selectors.hierarchy;

  function walk($node) {
    const label = cleanText($node.find(cfg.nodeLabelSelector).first().text()) || cleanText($node.contents().first().text());
    const children = [];
    $node.find(cfg.childListSelector).first().children(cfg.nodeSelector).each((_, childEl) => {
      children.push(walk($(childEl)));
    });
    return { label, children: children.length ? children : undefined };
  }

  const roots = [];
  $(cfg.treeRootSelector).first().children(cfg.nodeSelector).each((_, el) => {
    roots.push(walk($(el)));
  });

  return { tree: roots, _meta: { source: 'html', nodeCount: roots.length } };
}

/** Scrape a CSRF token value from a login page's HTML, if present. */
function extractCsrfToken(html, csrfSelector) {
  if (!csrfSelector) return null;
  const $ = cheerio.load(html);
  const val = $(csrfSelector).first().attr('value');
  return val || null;
}

/** Heuristic: does this HTML body look like the login page (i.e. session expired)? */
function looksLikeLoginPage(html, markers) {
  if (!html) return false;
  return markers.some((marker) => html.includes(marker));
}

module.exports = {
  parseMeterListHtml,
  parseMeterDetailHtml,
  parseConsumptionHtml,
  parseHierarchyHtml,
  extractCsrfToken,
  looksLikeLoginPage,
};
