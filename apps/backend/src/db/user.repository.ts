import { db } from './client';
import { users, userIdentities } from './schema';
import { User as SharedUser, NormalizedProfile, logger } from '@caroline/shared';
import { eq, and } from 'drizzle-orm';

export class UserRepository {
  /**
   * Find a user by their ID.
   */
  async findById(id: string): Promise<SharedUser | null> {
    const user = await db.query.users.findFirst({
      where: eq(users.id, id),
    });
    return (user as SharedUser) || null;
  }

  /**
   * Find a user by their SSO identity.
   */
  async findByIdentity(provider: string, providerUserId: string): Promise<SharedUser | null> {
    const result = await db.query.userIdentities.findFirst({
      where: and(
        eq(userIdentities.provider, provider),
        eq(userIdentities.providerUserId, providerUserId)
      ),
      with: {
        user: true,
      },
    });

    return (result?.user as SharedUser | undefined) ?? null;
  }

  /**
   * Find or create a user based on their normalized SSO profile.
   */
  async findOrCreateFromProfile(profile: NormalizedProfile): Promise<SharedUser> {
    return await db.transaction(async (tx) => {
      // 1. Try to find by identity
      const existingIdentity = await tx.query.userIdentities.findFirst({
        where: and(
          eq(userIdentities.provider, profile.provider),
          eq(userIdentities.providerUserId, profile.providerUserId)
        ),
      });

      if (existingIdentity) {
        const user = await tx.query.users.findFirst({
          where: eq(users.id, existingIdentity.userId),
        });
        if (user) return user as SharedUser;
      }

      // 2. Try to find by email
      let user = await tx.query.users.findFirst({
        where: eq(users.email, profile.email),
      });

      if (!user) {
        // 3. Create new user
        const [newUser] = await tx.insert(users).values({
          email: profile.email,
          displayName: profile.displayName,
          avatarUrl: profile.avatarUrl,
        }).returning();
        
        if (!newUser) throw new Error('Failed to create user');
        user = newUser;
        
        logger.info('Created new user', { 
          userId: user.id, 
          extra: { email: user.email } 
        });
      }

      if (!user) throw new Error('User not found');

      // Link the identity
      await tx.insert(userIdentities).values({
        userId: user.id,
        provider: profile.provider,
        providerUserId: profile.providerUserId,
      });
      logger.info('Linked new identity', { 
        userId: user.id, 
        extra: { provider: profile.provider } 
      });

      return user as SharedUser;
    });
  }
}
