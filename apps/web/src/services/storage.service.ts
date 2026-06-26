export type ColorMode = 
  | 'dark-whiteboard' 
  | 'light-whiteboard' 
  | 'dark-blackboard' 
  | 'light-blackboard';

export interface StorageSchema {
  'caroline_token': string;
  'caroline_theme': ColorMode;
}

export class StorageService {
  /**
   * Retrieves an item from local storage with type safety.
   */
  static getItem<K extends keyof StorageSchema>(key: K): StorageSchema[K] | null {
    try {
      const value = localStorage.getItem(key);
      if (value === null) return null;
      
      return value as StorageSchema[K];
    } catch (err) {
      const message = `Error reading from localStorage key "${key}"`;
      // Use dynamic import to avoid circular dep — StorageService is low-level
      void import('@caroline/shared').then(({ logger }) => {
        logger.warn(message, { key, error: { message: err instanceof Error ? err.message : String(err) } });
      }).catch(() => {});
      return null;
    }
  }

  static setItem<K extends keyof StorageSchema>(key: K, value: StorageSchema[K]): void {
    try {
      localStorage.setItem(key, value);
    } catch {
      // Silently fail — storage may be unavailable (private browsing, quota exceeded)
    }
  }

  static removeItem<K extends keyof StorageSchema>(key: K): void {
    try {
      localStorage.removeItem(key);
    } catch {
      // Silently fail
    }
  }

  /**
   * Clears all items managed by this service (optional).
   */
  static clearManaged(): void {
    const keys: (keyof StorageSchema)[] = ['caroline_token', 'caroline_theme'];
    keys.forEach(key => this.removeItem(key));
  }
}
