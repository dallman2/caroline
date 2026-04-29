export type MemberRole = 'owner' | 'member' | 'synthetic_agent';

export type Capability =
  | 'LOBBY_READ'
  | 'LOBBY_WRITE'
  | 'LOBBY_INVITE'
  | 'LOBBY_REVOKE'
  | 'LOBBY_DELETE';

const ROLE_CAPABILITIES: Record<MemberRole, Capability[]> = {
  owner: [
    'LOBBY_READ',
    'LOBBY_WRITE',
    'LOBBY_INVITE',
    'LOBBY_REVOKE',
    'LOBBY_DELETE',
  ],
  member: ['LOBBY_READ', 'LOBBY_WRITE'],
  synthetic_agent: ['LOBBY_READ'],
};

/**
 * Stateless permission checker.
 */
export function hasCapability(role: MemberRole, capability: Capability): boolean {
  return (ROLE_CAPABILITIES[role] || []).includes(capability);
}
