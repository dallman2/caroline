import passport from 'passport';
import { Strategy as GoogleStrategy } from 'passport-google-oauth20';
import { Strategy as GitHubStrategy } from 'passport-github2';
import jwt from 'jsonwebtoken';
import { 
  NormalizedProfile, 
  logger, 
  hasCapability, 
  Capability, 
  MemberRole,
  User
} from '@caroline/shared';
import { UserRepository } from '../db/user.repository';

export class AuthService {
  private userRepo: UserRepository;

  constructor() {
    this.userRepo = new UserRepository();
    this.initializeStrategies();
  }

  private initializeStrategies() {
    const callback = async (
      accessToken: string, 
      refreshToken: string, 
      profile: any, 
      done: any
    ) => {
      try {
        const normalized: NormalizedProfile = {
          provider: profile.provider as any,
          providerUserId: profile.id.toString(),
          email: profile.emails?.[0].value || '',
          displayName: profile.displayName || profile.username,
          avatarUrl: profile.photos?.[0].value
        };

        const user = await this.userRepo.findOrCreateFromProfile(normalized);
        return done(null, user);
      } catch (error) {
        logger.error('Error in SSO callback', { error: error as Error });
        return done(error);
      }
    };

    passport.use(new GoogleStrategy({
      clientID: process.env.GOOGLE_CLIENT_ID || 'dummy',
      clientSecret: process.env.GOOGLE_CLIENT_SECRET || 'dummy',
      callbackURL: "/auth/google/callback"
    }, callback));

    passport.use(new GitHubStrategy({
      clientID: process.env.GITHUB_CLIENT_ID || 'dummy',
      clientSecret: process.env.GITHUB_CLIENT_SECRET || 'dummy',
      callbackURL: "/auth/github/callback"
    }, callback));

    passport.serializeUser((user, done) => done(null, user));
    passport.deserializeUser((user: any, done) => done(null, user));
  }

  /**
   * Generates a JWT for a Caroline user.
   */
  generateToken(user: User): string {
    return jwt.sign(
      { sub: user.id, email: user.email },
      process.env.JWT_SECRET || 'change-me',
      { expiresIn: '7d' }
    );
  }

  /**
   * Verifies a JWT and returns the payload.
   */
  verifyToken(token: string): any {
    return jwt.verify(token, process.env.JWT_SECRET || 'change-me');
  }

  async checkPermission(role: MemberRole, capability: Capability): Promise<boolean> {
    return hasCapability(role, capability);
  }
}
