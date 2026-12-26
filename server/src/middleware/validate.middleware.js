import { ApiError } from '../utils/ApiError.js';

export function validate(schemas = {}) {
  return (req, _res, next) => {
    const validated = {};
    const details = [];

    for (const part of ['params', 'query', 'body']) {
      const schema = schemas[part];
      if (!schema) continue;

      const result = schema.safeParse(req[part] ?? {});
      if (!result.success) {
        for (const issue of result.error.issues) {
          details.push({
            location: part,
            field: issue.path.join('.') || part,
            message: issue.message,
          });
        }
      } else {
        validated[part] = result.data;
      }
    }

    if (details.length > 0) {
      return next(ApiError.validation('Request validation failed.', details));
    }

    req.validated = { ...(req.validated || {}), ...validated };
    if (validated.body !== undefined) {
      req.body = validated.body;
    }
    if (validated.params !== undefined) {
      req.params = validated.params;
    }
    // NOTE: In Express 5, req.query is a read-only getter — read parsed query from req.validated.query.
    return next();
  };
}
