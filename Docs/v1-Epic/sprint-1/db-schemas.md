# Work Item: Database Schema Design

## Objective
Define the PostgreSQL relational schema required to support lobbies, user identities, and access control.

## Scope
- User identity mapping for SSO.
- Lobby metadata and membership records.
- Support for persistent revocation.

## Tasks
- [ ] **Users Table:** Store unified `UserID`, email, and identity provider (Google/GitHub) mapping.
- [ ] **Lobbies Table:**
    - `lobby_id` (UUID).
    - `creator_id`.
    - `automerge_snapshot` (ByteA/Large Object).
    - `created_at` / `updated_at`.
- [ ] **Lobby Membership Table:**
    - Link `UserID` to `LobbyID`.
    - Role definition (Owner, Member, Synthetic Agent).
    - `revoked_at` timestamp for persistent access removal.
- [ ] **Audit Log (Optional for v1):** Track membership changes and owner transfers.

## Verification
- [ ] Run migration scripts and verify schema via `psql`.
- [ ] Verify that deleting a `lobby_membership` record correctly restricts API access for that user/lobby pair.
