export type SSOProvider = 'google' | 'github';

export interface User {
  id: string;
  email: string;
  displayName: string;
  avatarUrl?: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface UserIdentity {
  id: string;
  userId: string;
  provider: SSOProvider;
  providerUserId: string;
  createdAt: Date;
}

/**
 * Normalized profile data from SSO providers
 */
export interface NormalizedProfile {
  provider: SSOProvider;
  providerUserId: string;
  email: string;
  displayName: string;
  avatarUrl?: string;
}
