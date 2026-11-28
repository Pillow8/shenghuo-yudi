const prefix = 'shenghuo-yudi:v1:';

export function loadSession(key: string): unknown {
  try {
    const item = sessionStorage.getItem(prefix + key);
    return item === null ? undefined : JSON.parse(item);
  } catch {
    return undefined;
  }
}

export function saveSession(key: string, value: unknown): void {
  try {
    sessionStorage.setItem(prefix + key, JSON.stringify(value));
  } catch {
    // The current view remains usable if the browser denies storage.
  }
}
