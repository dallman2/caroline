# v1.1 Deferred Features

## 1. Synthetic Agent Action Requests (v1.1)
* Enabling write-access for headless agents requires complex resource governance (who pays the BYOK token cost for an agent's request?), conflict resolution (last-write-wins with Distiller arbitrating), and granular Trust Tiers. In v1, agents are read-only.

## 2. The tldraw Schema Migration Threat (v1.1)
* **Historical Op Coherence:** tldraw periodically ships breaking updates to its internal shape schemas. We must establish a migration pipeline capable of updating legacy Automerge document histories to new tldraw schemas over time *without* breaking the undo stack or corrupting the graph logic. This is deferred until v1.1 when long-lived, production reliance becomes a factor.
