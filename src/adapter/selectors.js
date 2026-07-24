/**
 * CSS selectors used to parse legacy HTML pages into structured data.
 *
 * UNVERIFIED — assumed (see PROTOCOL.md §3-4). These are written against a
 * *generic, best-guess* markup shape for an ops-style meter portal (a
 * `<table>` with a header row + data rows, ids in `data-id` attributes,
 * common Bootstrap-ish class names). They almost certainly need small edits
 * once you inspect the real DOM.
 *
 * Design choice: every selector list has multiple candidates ("a, b, c") so
 * the parser has a fighting chance of matching several common legacy
 * portal markup conventions out of the box. Rows/cells that don't match
 * anything land in `_meta.unparsed_rows` in the API response instead of
 * being silently dropped — see legacyClient.js.
 */

module.exports = {
  meterList: {
    // The repeating row for each meter in a listing table.
    rowSelector: 'table tbody tr, .meter-list .meter-row, [data-testid="meter-row"]',
    // Try to read an ID from a data attribute or from a link's href.
    idAttr: ['data-id', 'data-meter-id'],
    idLinkSelector: 'a[href*="/meters/"]',
    idFromHrefRegex: /\/meters\/([\w-]+)/,
    columns: {
      // column label (lowercased, from <th>) -> normalized field name
      'meter id': 'meterId',
      'id': 'meterId',
      'serial': 'serialNumber',
      'serial number': 'serialNumber',
      'name': 'name',
      'label': 'name',
      'location': 'location',
      'site': 'location',
      'status': 'status',
      'last reading': 'lastReading',
      'last reading date': 'lastReadingDate',
    },
  },

  meterDetail: {
    // Key/value pairs often rendered as definition lists or two-col tables.
    kvRowSelector: '.detail-table tr, dl.meter-detail > div, .meter-detail-row',
    keySelector: 'th, dt, .key, .label',
    valueSelector: 'td, dd, .value',
  },

  consumption: {
    rowSelector: 'table.consumption tbody tr, .consumption-row, table tbody tr',
    columns: {
      'date': 'date',
      'timestamp': 'date',
      'reading': 'reading',
      'consumption': 'consumptionKwh',
      'consumption (kwh)': 'consumptionKwh',
      'kwh': 'consumptionKwh',
      'cost': 'cost',
    },
  },

  hierarchy: {
    // Assume a nested <ul><li> tree or nested divs with indentation classes.
    treeRootSelector: '.hierarchy-tree, #hierarchy, ul.tree',
    nodeSelector: 'li',
    nodeLabelSelector: '> .node-label, > span, > a',
    childListSelector: '> ul',
  },

  pagination: {
    nextLinkSelector: 'a[rel="next"], a.next, .pagination a:contains("Next")',
  },
};
