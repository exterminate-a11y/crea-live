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
