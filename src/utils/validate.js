class ApiError extends Error {
  constructor(statusCode, code, message) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

function requireMeterId(req) {
  const { id } = req.params;
  if (!id || !/^[\w-]{1,128}$/.test(id)) {
    throw new ApiError(400, 'INVALID_METER_ID', 'Meter id must be a non-empty alphanumeric identifier.');
  }
  return id;
}

/** Optional ISO-date query params, validated but not required. */
function optionalDateRange(req) {
  const { from, to } = req.query;
  for (const [name, val] of [['from', from], ['to', to]]) {
    if (val !== undefined && Number.isNaN(Date.parse(val))) {
      throw new ApiError(400, 'INVALID_DATE', `Query param "${name}" must be a parseable date.`);
    }
  }
  return { from, to };
}

module.exports = { ApiError, requireMeterId, optionalDateRange };
