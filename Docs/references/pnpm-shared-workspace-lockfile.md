# pnpm shared-workspace-lockfile

The `shared-workspace-lockfile` setting (enabled by default in pnpm) dictates that a single `pnpm-lock.yaml` file is created at the root of the workspace to manage dependencies for all packages.

## Overview
When this setting is active, pnpm resolves all dependencies across all workspace projects and consolidates them into a unified lockfile. This approach is highly recommended for most monorepos to ensure consistency and speed.

## Pros
- **Consistency**: Prevents "version drift" where different packages inadvertently use different versions of the same library (e.g., having multiple versions of `react` or `lodash` in the same repo).
- **Installation Performance**: Consolidation allows pnpm to perform a single resolution step for the entire workspace. This is much faster than running separate resolutions for each package.
- **Disk Space Efficiency**: Enhances pnpm's ability to deduplicate and hard-link dependencies across the entire workspace.
- **Streamlined Maintenance**: Security patches and dependency upgrades can be applied globally in one go.
- **Improved Code Reviews**: Reviewers only need to check one lockfile for changes, providing a clear picture of the project's dependency health.

## Cons & Considerations for Large Monorepos
- **Lockfile Size**: In extremely large monorepos (hundreds or thousands of packages), the `pnpm-lock.yaml` can grow to be very large. This can lead to slow Git operations and difficult-to-read diffs.
- **Merge Conflicts**: Since every dependency change affects the same root lockfile, developers working on different packages may frequently encounter merge conflicts in the lockfile.
- **Resolution Overhead**: At extreme scales, the memory and CPU required to resolve the entire workspace's dependency graph into a single file can become a bottleneck.
- **CI Caching**: If your CI pipeline is not optimized (e.g., using `pnpm install --filter`), a change in any package's dependencies might trigger a re-installation of the entire workspace.

## Recommendation for Project Caroline
Given the current scale of Project Caroline, **`shared-workspace-lockfile` should remain enabled**. It ensures that our shared packages (`@caroline/shared`, `@caroline/testing`) and apps stay aligned. We should monitor the lockfile size as the project grows and utilize `pnpm install --filter` in CI to maintain performance.

## References
- [pnpm Workspaces Documentation](https://pnpm.io/workspaces)
- [pnpm Docker Guide](https://pnpm.io/docker)
