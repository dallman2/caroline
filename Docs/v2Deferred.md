# v2 Deferred Features

## 1. Internal Agentic Nodes & Cloud Sandbox Security (v2)
* Incorporating "Active Agentic Nodes" locally inside Caroline requires micro-VM isolation (e.g., Firecracker), egress network allowlists, and internal secrets passthrough.

## 2. Active Multimodal Vision (v2)
* **Peripheral Vision Tracker**: Extract physical state (posture, gaze) locally via TensorFlow.js. Monitors webcam feeds locally to extract metadata without streaming raw video.
* Routing live meeting video to a multimodal Foveal Engine, and passing user-snipped ROI bitmaps to a multimodal LLM to auto-populate structured metadata.

## 3. Co-location & Diarization Heuristics (v2)
* **Co-location Detection**: Use network/latency correlation or audio fingerprinting to detect if two users are in the same room.
* **Primary Transcriber Election**: Automatically elect a single client to perform transcription when co-location is detected to prevent duplicate "echo" transcripts.

## 4. Heterogeneous Model Tooling (v2)
* Supporting Anthropic-style XML tool schemas and non-OpenAI API formats inside the BYOK Distiller.

## 4. Cross-Lobby Connections (v2)
* Implementing "Graph Portals" allowing nodes to share direct semantic edges across isolated CRDT documents.

## 5. Granular Attribute-Based Access Control (v2)
* Replace the hand-rolled stateless RBAC system with a dedicated library like CASL to support complex, attribute-based permissions and dynamic policies.
