import { createApiClient } from '@caroline/shared';
import { StorageService } from './storage.service';

/**
 * Type-safe API client wrapper around native fetch for the Web.
 */
export const apiClient = createApiClient({
  getHeaders: () => {
    const token = StorageService.getItem('caroline_token');
    const headers: Record<string, string> = {};
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }
    return headers;
  }
});

export type { 
  ApiRoute, 
  ApiMethod, 
  ApiResponse, 
  ApiBody, 
  ApiQuery,
  ExtractRouteParams 
} from '@caroline/shared';
