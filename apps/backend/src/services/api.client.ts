import { createApiClient } from '@caroline/shared';

/**
 * Creates an internal API client for service-to-service communication.
 */
export function createInternalClient(baseUrl: string) {
  return createApiClient({
    baseUrl,
    // Add internal service-to-service auth headers if needed
  });
}
