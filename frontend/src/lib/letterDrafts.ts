const PREFIX = 'wrapped-letter:';

// Storage can be full or blocked; losing a draft must never break the page
function safely<T>(action: () => T): T | undefined {
  try {
    return action();
  } catch {
    return undefined;
  }
}

/** Unsealed letters, kept only in this browser until sealed or logged out */
export const letterDrafts = {
  get: (key: string): string => safely(() => localStorage.getItem(PREFIX + key)) ?? '',
  set: (key: string, text: string) => safely(() => localStorage.setItem(PREFIX + key, text)),
  clear: (key: string) => safely(() => localStorage.removeItem(PREFIX + key)),
  clearAll: () =>
    safely(() =>
      Object.keys(localStorage)
        .filter((key) => key.startsWith(PREFIX))
        .forEach((key) => localStorage.removeItem(key))
    ),
};
