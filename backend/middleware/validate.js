import { validationResult } from 'express-validator';
import { fail } from '../utils/http.js';

export function validateRequest(req, res, next) {
  const errors = validationResult(req);
  if (errors.isEmpty()) return next();
  return fail(res, 422, 'VALIDATION_ERROR', 'Please correct the highlighted fields.', errors.array({ onlyFirstError: true }));
}
