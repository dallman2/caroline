import type { 
  ApiRoute, 
  ApiMethod, 
  ApiResponse, 
  ApiBody, 
  ApiQuery,
  ExtractRouteParams 
} from './api';

export interface ApiClientConfig {
  baseUrl?: string;
  getHeaders?: () => Promise<Record<string, string>> | Record<string, string>;
}

/**
 * Creates a type-safe API client.
 */
export function createApiClient(config: ApiClientConfig = {}) {
  return async function apiClient<
    R extends ApiRoute, 
    M extends ApiMethod<R>
  >(
    route: R,
    options: {
      method: M;
      params: ExtractRouteParams<R>;
      body?: ApiBody<R, M>;
      query?: ApiQuery<R, M>;
      headers?: Record<string, string>;
    }
  ): Promise<ApiResponse<R, M>> {
    const { baseUrl = '', getHeaders } = config;

    // 1. Interpolate path parameters
    let path: string = route;
    const params = options.params as Record<string, string>;
    for (const [key, value] of Object.entries(params)) {
      path = path.replace(`:${key}`, encodeURIComponent(value));
    }

    // 2. Append query parameters
    if (options.query) {
      const searchParams = new URLSearchParams();
      for (const [key, value] of Object.entries(options.query)) {
        if (value !== undefined) {
          searchParams.append(key, String(value));
        }
      }
      const queryString = searchParams.toString();
      if (queryString) {
        path += `?${queryString}`;
      }
    }

    const url = baseUrl + path;

    // 3. Prepare headers
    const headers = new Headers(options.headers);
    if (getHeaders) {
      const extraHeaders = await getHeaders();
      for (const [key, value] of Object.entries(extraHeaders)) {
        headers.set(key, value);
      }
    }
    
    if (options.body && !(options.body instanceof FormData)) {
      headers.set('Content-Type', 'application/json');
    }

    // 4. Execute fetch
    const response = await fetch(url, {
      method: options.method,
      headers,
      body: options.body ? JSON.stringify(options.body) : undefined,
    });

    // 5. Handle errors
    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      const error = Object.assign(
        new Error(errorData.error || `HTTP error! status: ${response.status}`),
        { status: response.status }
      );
      throw error;
    }

    // 6. Handle empty response (204 No Content) — no-unsafe-return boundary
    if (response.status === 204) {
      return undefined as ApiResponse<R, M>;
    }

    // 7. Return typed response
    return response.json() as Promise<ApiResponse<R, M>>;
  };
}
