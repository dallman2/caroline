import passport from 'passport';
import { Strategy as GoogleStrategy } from 'passport-google-oauth20';
import { Strategy as GitHubStrategy, StrategyOptions as GitHubStrategyOptions } from 'passport-github2';
import jwt from 'jsonwebtoken';
import { 
  NormalizedProfile, 
  logger, 
  hasCapability, 
  Capability, 
  MemberRole,
  User,
  JWTPayload
} from '@caroline/shared';
import { UserRepository } from '../db/user.repository';
import { db } from '../db/client';
import { lobbyInvites, lobbyMemberships } from '../db/schema';
import { eq, and, isNull } from 'drizzle-orm';
import { v4 as uuidv4 } from 'uuid';

export class AuthService {
  private userRepo: UserRepository;

  constructor(userRepo?: UserRepository) {
    this.userRepo = userRepo || new UserRepository();
    this.initializeStrategies();
  }

  private initializeStrategies() {
    const callback = async (
      _accessToken: string, 
      _refreshToken: string, 
      profile: passport.Profile, 
      done: (error?: unknown, user?: User | false | null) => void
    ) => {
      try {
        const user = await this.handleSSOCallback(profile);
        return done(null, user);
      } catch (error) {
        logger.error('Error in SSO callback', { error: error as Error });
        return done(error);
      }
    };

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    passport.use(new (GoogleStrategy as any)({
      clientID: process.env['GOOGLE_CLIENT_ID'] || 'dummy',
      clientSecret: process.env['GOOGLE_CLIENT_SECRET'] || 'dummy',
      callbackURL: process.env['GOOGLE_CALLBACK_URL'] || "/auth/google/callback"
    }, callback));

    passport.use(new GitHubStrategy({
      clientID: process.env['GITHUB_CLIENT_ID'] || 'dummy',
      clientSecret: process.env['GITHUB_CLIENT_SECRET'] || 'dummy',
      callbackURL: process.env['GITHUB_CALLBACK_URL'] || "/auth/github/callback"
    } as GitHubStrategyOptions, callback));

    passport.serializeUser((user, done) => done(null, user));
    passport.deserializeUser((user: User, done) => done(null, user));
  }

  /**
   * Internal logic for handling SSO profile normalization and user lookup.
   */
  async handleSSOCallback(profile: passport.Profile): Promise<User> {
    const normalized: NormalizedProfile = {
      provider: profile.provider as 'google' | 'github',
      providerUserId: profile.id,
      email: profile.emails?.[0]?.value || '',
      displayName: profile.displayName || profile.username || 'Anonymous',
      avatarUrl: profile.photos?.[0]?.value
    };

    return await this.userRepo.findOrCreateFromProfile(normalized);
  }

  async getUserById(id: string): Promise<User | null> {
    return await this.userRepo.findById(id);
  }

  /**
   * Generates a JWT for a Caroline user.
   */
  generateToken(user: User): string {
    const payload: JWTPayload = { sub: user.id, email: user.email };
    return jwt.sign(
      payload,
      process.env['JWT_SECRET'] || 'change-me',
      { expiresIn: '7d' }
    );
  }

  /**
   * Verifies a JWT and returns the payload.
   */
  verifyToken(token: string): JWTPayload {
    return jwt.verify(token, process.env['JWT_SECRET'] || 'change-me') as JWTPayload;
  }

  /**
   * Generates a single-use 24h invite token for a lobby.
   */
  async generateInviteToken(lobbyId: string): Promise<string> {
    const token = uuidv4();
    const expiresAt = new Date();
    expiresAt.setHours(expiresAt.getHours() + 24);

    await db.insert(lobbyInvites).values({
      lobbyId,
      token,
      expiresAt
    });

    return token;
  }

  /**
   * Accepts an invite and creates a membership.
   */
  async acceptInvite(userId: string, token: string): Promise<string> {
    const [invite] = await db.select()
      .from(lobbyInvites)
      .where(and(
        eq(lobbyInvites.token, token),
        isNull(lobbyInvites.usedAt)
      ));

    if (!invite || invite.expiresAt < new Date()) {
      throw new Error('Invalid or expired invite');
    }

    // Mark as used
    await db.update(lobbyInvites)
      .set({ usedAt: new Date() })
      .where(eq(lobbyInvites.id, invite.id));

    // Create membership
    await db.insert(lobbyMemberships).values({
      lobbyId: invite.lobbyId,
      userId,
      role: 'member'
    }).onConflictDoNothing();

    return invite.lobbyId;
  }

  /**
   * Revokes a user's membership.
   */
  async revokeMembership(lobbyId: string, userId: string): Promise<void> {
    await db.delete(lobbyMemberships)
      .where(and(
        eq(lobbyMemberships.lobbyId, lobbyId),
        eq(lobbyMemberships.userId, userId)
      ));
    
    logger.info('Revoked lobby membership', { lobbyId, userId });
  }

  async checkPermission(role: MemberRole, capability: Capability): Promise<boolean> {
    return hasCapability(role, capability);
  }
}
