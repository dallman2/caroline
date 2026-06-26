import type { User } from '@caroline/shared';
import { logger } from '@caroline/shared';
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
    } catch (err) {
      const status = (err as { status?: number })?.status;
      if (status === 401 || status === 403) {
        this.removeToken();
      }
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
      logger.error('Failed to fetch lobbies', { error: { message: error instanceof Error ? error.message : String(error) } });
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
      logger.error('Failed to create lobby', { error: { message: error instanceof Error ? error.message : String(error) } });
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
      logger.error('Failed to delete lobby', { error: { message: error instanceof Error ? error.message : String(error) } });
      return false;
    }
  }

  static async joinLobby(id: string) {
    try {
      await apiClient('/api/v1/lobby/:id/join', {
        method: 'POST',
        params: { id }
      });
      return true;
    } catch (error) {
      logger.error('Failed to join lobby', { error: { message: error instanceof Error ? error.message : String(error) } });
      return false;
    }
  }

  static getLoginUrl(provider: 'google' | 'github'): string {
    const origin = encodeURIComponent(window.location.origin);
    return `${API_URL}/auth/${provider}?origin=${origin}`;
  }
}
