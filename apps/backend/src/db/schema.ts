import { pgTable, uuid, varchar, text, timestamp, pgEnum, primaryKey, jsonb } from 'drizzle-orm/pg-core';
import { relations } from 'drizzle-orm';

export const memberRoleEnum = pgEnum('member_role', ['owner', 'member', 'synthetic_agent']);

export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  email: varchar('email', { length: 255 }).unique().notNull(),
  displayName: varchar('display_name', { length: 255 }).notNull(),
  avatarUrl: text('avatar_url'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
});

export const usersRelations = relations(users, ({ many }) => ({
  identities: many(userIdentities),
  memberships: many(lobbyMemberships),
  ownedLobbies: many(lobbies),
}));

export const userIdentities = pgTable('user_identities', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  provider: varchar('provider', { length: 50 }).notNull(),
  providerUserId: varchar('provider_user_id', { length: 255 }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
});

export const userIdentitiesRelations = relations(userIdentities, ({ one }) => ({
  user: one(users, {
    fields: [userIdentities.userId],
    references: [users.id],
  }),
}));

export const lobbies = pgTable('lobbies', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: varchar('name', { length: 255 }),
  creatorId: uuid('creator_id').references(() => users.id).notNull(),
  automergeSnapshot: text('automerge_snapshot'), // Current master state (last 48h history)
  snapshotHistory: jsonb('snapshot_history').default([]).notNull(), // Last 5 daily snapshots
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
});

export const lobbiesRelations = relations(lobbies, ({ one, many }) => ({
  creator: one(users, {
    fields: [lobbies.creatorId],
    references: [users.id],
  }),
  memberships: many(lobbyMemberships),
}));

export const lobbyMemberships = pgTable('lobby_memberships', {
  lobbyId: uuid('lobby_id').references(() => lobbies.id, { onDelete: 'cascade' }).notNull(),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  role: memberRoleEnum('role').default('member').notNull(),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
  joinedAt: timestamp('joined_at', { withTimezone: true }).defaultNow(),
}, (table) => {
  return [
    primaryKey({ columns: [table.lobbyId, table.userId] }),
  ];
});

export const lobbyMembershipsRelations = relations(lobbyMemberships, ({ one }) => ({
  lobby: one(lobbies, {
    fields: [lobbyMemberships.lobbyId],
    references: [lobbies.id],
  }),
  user: one(users, {
    fields: [lobbyMemberships.userId],
    references: [users.id],
  }),
}));

export const lobbyInvites = pgTable('lobby_invites', {
  id: uuid('id').primaryKey().defaultRandom(),
  lobbyId: uuid('lobby_id').references(() => lobbies.id, { onDelete: 'cascade' }).notNull(),
  token: text('token').unique().notNull(),
  usedAt: timestamp('used_at', { withTimezone: true }),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
});
