# Frontend Audio Routing Topology

This document describes the audio graph and network routing used by the Caroline frontend to capture, monitor, and transport audio for transcription.

## 1. Local Audio Graph (Web Audio API)

The local graph is designed to capture microphone input for two parallel purposes:
1.  **Telemetry:** Real-time volume monitoring and Voice Activity Detection (VAD).
2.  **Transport:** Encoding and streaming to the backend via WebRTC.

```mermaid
graph TD
    subgraph "Hardware"
        Mic[Physical Microphone]
    end

    subgraph "Browser (Main Thread)"
        Stream[MediaStream / getUserMedia]
        Source[AudioContext.MediaStreamSource]
        Analyser[AnalyserNode: Time-Domain RMS]
        Mute[GainNode: gain=0]
        Dest[AudioContext.destination]
        
        Mic --> Stream
        Stream --> Source
        Source --> Analyser
        Analyser --> Mute
        Mute --> Dest
        
        subgraph "VAD Logic"
            Monitor[Volume Polling Interval]
            Gate[Silence Gate: 1.2s delay]
            Analyser -.-> Monitor
            Monitor --> Gate
        end
    end

    subgraph "WebRTC Transport"
        Producer[Mediasoup Producer]
        Transport[SendTransport: DTLS/SCTP]
        
        Stream --> Producer
        Gate -- "Resume / Pause" --> Producer
        Producer --> Transport
    end

    subgraph "Backend"
        SFU[Mediasoup SFU: caroline-backend]
        Worker[Audio Worker: caroline-audio-worker]
        
        Transport -- "Encrypted RTP" --> SFU
        SFU -- "Plain RTP (UDP)" --> Worker
    end
```

## 2. Key Routing Principles

-   **Muted Destination Routing:** The local `AnalyserNode` is connected to a muted `GainNode` which terminates in the `AudioContext.destination`. This prevents the browser from optimizing the node into a "silent/suspended" state (common on macOS).
-   **RMS-Based Detection:** Monitoring uses Root Mean Square (RMS) calculation on raw time-domain bytes for accurate "loudness" detection, rather than simple frequency averaging.
-   **Edge-Side Gating:** The VAD logic controls the state of the Mediasoup `Producer`. When silence is detected for >1.2 seconds, the producer is paused, halting the transmission of RTP packets to the cloud to save bandwidth and compute.
-   **Stateless SFU-to-Worker Pipe:** The backend pipes the encrypted WebRTC stream into a local `PlainTransport` which sends unencrypted UDP packets to the `Audio Worker` for batch processing.
