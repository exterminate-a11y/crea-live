// Errors from the view carry a `code` the UI can turn into a friendly message:
// 'NO_WEBGL'  3D could not start on this device
// 'BAD_INPUT' a caller passed something the view cannot use (a bug, not a user mistake)
// 'NO_MODEL'  the catalogue has an item that items.js cannot draw
export class ViewError extends Error {
  constructor(code, message, options) {
    super(message, options);
    this.name = 'ViewError';
    this.code = code;
  }
}

export function finite(value, name) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new ViewError('BAD_INPUT', `${name} must be a finite number`);
  }
  return value;
}

/** Runs `read`, which takes values out of an argument; anything that goes wrong there is bad input. */
export function reading(what, read) {
  try {
    return read();
  } catch (cause) {
    if (cause instanceof ViewError) throw cause;
    throw new ViewError('BAD_INPUT', `${what} could not be read`, { cause });
  }
}

/** The fields of an object, for a function that needs one. */
export function fieldsOf(value, what) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) throw new ViewError('BAD_INPUT', `${what} needs an object`);
  return value;
}

/** An id, or undefined when it is not given. */
export function idOrNone(value, name) {
  if (value == null) return undefined;
  if (typeof value !== 'string' || value === '') throw new ViewError('BAD_INPUT', `${name} must be text`);
  return value;
}

/** A value as it can be put in a message; only text is repeated. */
export const named = (value) => (typeof value === 'string' ? `"${value}"` : `of type ${typeof value}`);
