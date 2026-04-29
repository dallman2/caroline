# Redis Ambient Buffer Architecture

This document illustrates the data flow for the ambient metadata buffer, which serves as the "short-term memory" of the system before processing by the Distiller LLM.

## System Diagram

```mermaid
graph TD
    subgraph "The Edge (Client)"
        HC[Human Client] -- "POST /stream (JWT)" --> API[Backend API]
    end

    subgraph "App Cluster"
        API -- "XADD (MAXLEN ~10000)" --> RS[(Redis Stream)]
        DW[Distiller Worker] -- "XREVRANGE" --> RS
        DW -- "Update State" --> AM[Automerge Doc]
    end

    subgraph "Concepts"
        RS -- "lobby:ID:stream" --> LC[Lobby Context]
    end

    style RS fill:#f96,stroke:#333,stroke-width:2px
    style DW fill:#bbf,stroke:#333,stroke-width:2px
```

## Data Flow Description

1.  **Ingest (Ingress):** Human clients send locally processed metadata (transcripts, posture, gaze) to the Backend API via a protected endpoint.
2.  **Buffering (Redis Streams):**
    *   The Backend uses the `XADD` command to append the data to a lobby-specific Redis Stream (`lobby:{id}:stream`).
    *   **Sliding Window:** We use the `MAXLEN ~ 10000` strategy. This ensures that only the most recent ~10,000 events are retained, preventing memory overflow while maintaining enough context for the AI.
3.  **Consumption (Egress):**
    *   The **Distiller Worker** polls or reads fragments from the stream using `XREVRANGE`.
    *   This "short-term memory" is then used to generate concept patches which are eventually committed to the persistent **Automerge** state.

## Key Redis Commands Used
- `XADD`: Append new metadata to the stream with automatic ID generation.
- `XREVRANGE`: Retrieve the most recent N items for the Distiller to process.
- `MAXLEN`: Maintain a rolling buffer of relevant context.
