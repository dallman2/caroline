import type { User } from '@caroline/shared';
import { StorageService, type StorageSchema } from './storage.service';
import { apiClient } from './api.client';

const API_URL = ''; // Uses relative paths via Vite proxy in dev

export class AuthService {
  private static TOKEN_KEY: keyof StorageSchema = 'caroline_token';

  static setToken(token: string) {
    StorageService.setItem(this.TOKEN_KEY, token);
  }

  static getToken(): string | null {
    return StorageService.getItem(this.TOKEN_KEY);
  }

  static removeToken() {
    StorageService.removeItem(this.TOKEN_KEY);
  }

  static async getCurrentUser(): Promise<User | null> {
    const token = this.getToken();
    if (!token) return null;

    try {
      return await apiClient('/auth/me', {
        method: 'GET',
        params: {}
      });
    } catch {
      this.removeToken();
      return null;
    }
  }

  static async getLobbies() {
    try {
      return await apiClient('/api/v1/lobby', {
        method: 'GET',
        params: {}
      });
    } catch (error) {
      console.error('Failed to fetch lobbies', error);
      return [];
    }
  }

  static async createLobby(name?: string) {
    try {
      return await apiClient('/api/v1/lobby', {
        method: 'POST',
        params: {},
        body: { name }
      });
    } catch (error) {
      console.error('Failed to create lobby', error);
      return null;
    }
  }

  static async deleteLobby(id: string) {
    try {
      await apiClient('/api/v1/lobby/:id', {
        method: 'DELETE',
        params: { id }
      });
      return true;
    } catch (error) {
      console.error('Failed to delete lobby', error);
      return false;
    }
  }

  static getLoginUrl(provider: 'google' | 'github'): string {
    const origin = encodeURIComponent(window.location.origin);
    return `${API_URL}/auth/${provider}?origin=${origin}`;
  }
}
