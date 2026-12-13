// The error type of the model, and the argument checks every export shares.
// Only null and undefined mean "not given"; '', 0, false and NaN are values and get checked.

export class ModelError extends Error {
  /** @param {string} code short machine-readable reason, e.g. 'bad-argument' */
  constructor(code, message) {
    super(message);
    this.name = 'ModelError';
    this.code = code;
  }
}

export function fail(code, message) {
  throw new ModelError(code, message);
}

/** Runs `read`; anything thrown while reading a foreign object becomes a ModelError. */
export function guard(code, what, read) {
  try {
    return read();
  } catch (err) {
    if (err instanceof ModelError) throw err;
    return fail(code, `${what} could not be read`);
  }
}

export function checkNumber(value, what, code = 'bad-argument') {
  if (typeof value !== 'number' || !Number.isFinite(value)) fail(code, `${what} must be a finite number`);
  return value;
}

export function checkInteger(value, what, min, max, code = 'bad-argument') {
  if (!Number.isInteger(value) || value < min || value > max) {
    fail(code, `${what} must be a whole number from ${min} to ${max}`);
  }
  return value;
}

export function checkText(value, what, maxLength, code = 'bad-argument') {
  if (typeof value !== 'string' || value === '' || value.length > maxLength) {
    fail(code, `${what} must be text of 1 to ${maxLength} characters`);
  }
  return value;
}

/**
 * Copies the named options out of an object. A missing options argument gives {};
 * options that are null or undefined are left out. Unknown option names are an error.
 */
export function readOptions(options, names, what) {
  if (options == null) return {};
  return guard('bad-argument', what, () => {
    if (typeof options !== 'object' || Array.isArray(options)) fail('bad-argument', `${what} must be an object`);
    const out = {};
    for (const key of Reflect.ownKeys(options)) {
      if (!names.includes(key)) fail('bad-argument', `${what} has an unknown option ${String(key)}`);
      if (options[key] != null) out[key] = options[key];
    }
    return out;
  });
}
