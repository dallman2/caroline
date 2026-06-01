import { describe, it, expect, vi, beforeEach } from 'vitest';
import { AuthService } from './auth.service';
import { User } from '@caroline/shared';
import type { UserRepository } from '../db/user.repository';
import type { Profile } from 'passport';

describe('AuthService', () => {
  let authService: AuthService;
  let mockUserRepo: Record<string, ReturnType<typeof vi.fn>>;

  const mockUser: User = {
    id: 'user-123',
    email: 'test@example.com',
    displayName: 'Test User',
    avatarUrl: 'https://example.com/avatar.png',
    createdAt: new Date(),
    updatedAt: new Date()
  };

  beforeEach(() => {
    mockUserRepo = {
      findOrCreateFromProfile: vi.fn().mockResolvedValue(mockUser)
    };
    authService = new AuthService(mockUserRepo as unknown as UserRepository);
  });

  describe('JWT Management', () => {
    it('should generate a valid JWT', () => {
      const token = authService.generateToken(mockUser);
      expect(token).toBeDefined();
      
      const payload = authService.verifyToken(token);
      expect(payload.sub).toBe(mockUser.id);
      expect(payload.email).toBe(mockUser.email);
    });

    it('should throw on invalid token', () => {
      expect(() => authService.verifyToken('invalid-token')).toThrow();
    });
  });

  describe('OAuth2 Normalization', () => {
    it('should normalize Google profile correctly', async () => {
      const googleProfile = {
        provider: 'google',
        id: 'google-id-123',
        emails: [{ value: 'google@example.com' }],
        displayName: 'Google User',
        photos: [{ value: 'https://google.com/photo.png' }]
      };

      const user = await authService.handleSSOCallback(googleProfile);
      
      expect(user).toEqual(mockUser);
      expect(mockUserRepo.findOrCreateFromProfile).toHaveBeenCalledWith({
        provider: 'google',
        providerUserId: 'google-id-123',
        email: 'google@example.com',
        displayName: 'Google User',
        avatarUrl: 'https://google.com/photo.png'
      });
    });

    it('should normalize GitHub profile correctly', async () => {
      const githubProfile = {
        provider: 'github',
        id: 'github-id-456',
        displayName: 'GitHub User',
        emails: [{ value: 'github@example.com' }],
        username: 'githubuser',
        photos: [{ value: 'https://github.com/photo.png' }]
      };

      const user = await authService.handleSSOCallback(githubProfile as Profile);
      expect(user).toEqual(mockUser);
      expect(mockUserRepo.findOrCreateFromProfile).toHaveBeenCalledWith({
        provider: 'github',
        providerUserId: 'github-id-456',
        email: 'github@example.com',
        displayName: 'GitHub User',
        avatarUrl: 'https://github.com/photo.png'
      });
    });
  });
});
