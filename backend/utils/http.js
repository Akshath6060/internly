export const ok = (res, data, message) => res.json({ success: true, ...(message ? { message } : {}), data });
export const created = (res, data, message) => res.status(201).json({ success: true, ...(message ? { message } : {}), data });
export const fail = (res, status, code, message, details) => res.status(status).json({
  success: false,
  error: { code, message, ...(details ? { details } : {}) }
});

export const asyncHandler = handler => (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
