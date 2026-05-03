import axios from 'axios';
import type { User } from '@caroline/shared';
import { StorageService, type StorageSchema } from './storage.service';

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
      const response = await axios.get(`${API_URL}/auth/me`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      return response.data;
    } catch (error) {
      this.removeToken();
      return null;
    }
  }

  static async getLobbies(): Promise<any[]> {
    const token = this.getToken();
    if (!token) return [];

    try {
      const response = await axios.get(`${API_URL}/api/v1/lobby`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      return response.data;
    } catch (error) {
      console.error('Failed to fetch lobbies', error);
      return [];
    }
  }

  static async createLobby(name?: string): Promise<{ id: string } | null> {
    const token = this.getToken();
    if (!token) return null;

    try {
      const response = await axios.post(`${API_URL}/api/v1/lobby`, { name }, {
        headers: { Authorization: `Bearer ${token}` }
      });
      return response.data;
    } catch (error) {
      console.error('Failed to create lobby', error);
      return null;
    }
  }

  static getLoginUrl(provider: 'google' | 'github'): string {
    const origin = encodeURIComponent(window.location.origin);
    return `${API_URL}/auth/${provider}?origin=${origin}`;
  }
}
