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
      
      // Attempt to parse JSON if it looks like an object/array, 
      // but for simple strings (like tokens) we return them directly.
      // In our current schema, both are strings/unions.
      return value as StorageSchema[K];
    } catch (error) {
      console.error(`Error reading from localStorage key "${key}":`, error);
      return null;
    }
  }

  /**
   * Sets an item in local storage with type safety.
   */
  static setItem<K extends keyof StorageSchema>(key: K, value: StorageSchema[K]): void {
    try {
      localStorage.setItem(key, value);
    } catch (error) {
      console.error(`Error writing to localStorage key "${key}":`, error);
    }
  }

  /**
   * Removes an item from local storage.
   */
  static removeItem<K extends keyof StorageSchema>(key: K): void {
    try {
      localStorage.removeItem(key);
    } catch (error) {
      console.error(`Error removing localStorage key "${key}":`, error);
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
