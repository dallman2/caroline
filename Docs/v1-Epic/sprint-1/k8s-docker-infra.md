# Work Item: Infrastructure Setup (K8s & Docker)

## Objective
Establish the local "production-style" execution environment using Docker and Kubernetes to host the Caroline backend services.

## Scope
- Base Dockerfiles for all TypeScript services.
- Kubernetes manifests for local deployment (Kind/Minikube/Docker Desktop).
- Integration of the database and cache layers into the cluster.

## Tasks
- [ ] **Dockerization:** Create optimized multi-stage `Dockerfile`s for the Backend and Distiller services.
- [ ] **Local K8s Cluster:** Configure a `kind-config.yaml` or equivalent for local cluster orchestration.
- [ ] **Core Manifests:**
    - [ ] `deployment.yaml` for the Backend API.
    - [ ] `service.yaml` (NodePort/LoadBalancer) for local ingress.
- [ ] **Infrastructure Manifests:**
    - [ ] Helm chart or YAML manifests for PostgreSQL (Persistence enabled).
    - [ ] Helm chart or YAML manifests for Redis (Streams support).
- [ ] **Environment Secrets:** Setup `Secret` and `ConfigMap` templates for API keys and DB credentials.

## Verification
- [ ] Run `kubectl get pods` and verify all services are in `Running` state.
- [ ] Verify logs of the Backend service show successful connection to Postgres and Redis.
