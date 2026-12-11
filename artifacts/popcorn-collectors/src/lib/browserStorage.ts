type SessionStorageProvider = () => Pick<Storage, 'getItem'>;

export function safeGetSessionStorageItem(
  key: string,
  getStorage: SessionStorageProvider = () => window.sessionStorage,
): string | null {
  try {
    return getStorage().getItem(key);
  } catch {
    return null;
  }
}
