const HANDLE_PATTERN = /^[A-Za-z0-9_]{1,15}$/;

export function validateHandle(handle: string): boolean {
  return HANDLE_PATTERN.test(handle.trim());
}

export function normalizeHandle(handle: string): string {
  return handle.trim().toLowerCase();
}
