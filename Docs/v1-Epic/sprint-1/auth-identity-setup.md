# Work Item: Auth & Identity (SSO & JWT)

## Objective
Implement a secure, single-sign-on identity system and a delegated invite mechanism.

## Scope
- Passport.js integration for Google/GitHub SSO.
- JWT-based single-use invite links.
- Session management.

## Tasks
- [ ] **SSO Configuration:** Integrate Passport.js with Google and GitHub OAuth2 strategies.
- [ ] **Identity Mapping:** Logic to ensure a user logging in via different providers is linked to a single Caroline `UserID` if the email matches.
- [ ] **Invite Generator:** `POST /api/v1/lobby/:id/invite` to create a 24-hour, single-use JWT.
- [ ] **JWT Validation:** Middleware to validate invite links and create a `lobby_membership` record upon first use.
- [ ] **Revocation Signal:** Logic to instantly drop active WebSocket/SSE connections when a user's membership is revoked.

## Verification
- [ ] **Auth Flow:** Verify successful login and User record creation via Google/GitHub.
- [ ] **Invite Security:** Verify that an expired or previously used JWT invite link returns a 403 Forbidden error.
- [ ] **Revocation Test:** Manually revoke a member in the DB and verify their active session is terminated within <1s.
