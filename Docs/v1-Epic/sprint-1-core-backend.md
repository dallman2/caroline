# Sprint 1: Core Foundation (Backend & State)

## Objective
Establish the local infrastructure, persistent state management, and basic authentication required for the Caroline backend.

## Tasks
- [ ] **Local K8s Cluster:** Set up a reproducible local environment using Minikube, Kind, or Docker Compose.
- [ ] **Ambient Buffer:** Deploy Redis to handle ephemeral master transcript streams.
- [ ] **Automerge Persistence:** Implement the backend service for merging patches and enforcing the 48-hour compaction policy.
- [ ] **Identity & Auth:** Integrate Google/GitHub SSO and implement the single-use JWT invite link logic.
- [ ] **Lobby Database:** Create the `lobby_membership` schema to track persistent access and handle revocation.
