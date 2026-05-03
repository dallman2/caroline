# Audio Processing Pipeline Audit: Project Caroline

## 1. Executive Summary
The current audio processing pipeline in Project Caroline's backend is a functional prototype that successfully bridges WebRTC media streams with cloud-based transcription services. However, the architecture relies heavily on expensive OS-level process spawning and local filesystem state, making it a significant bottleneck for scaling. This document outlines the current state, identifies critical risks, and proposes architectural alternatives.

## 2. Architecture Diagram

```mermaid
graph TD
    subgraph "Edge"
        UC[User Client] -->|Opus/WebRTC| MS
    end

    subgraph "Backend (Node.js)"
        MS(Mediasoup SFU) -->|RTP| TM[TranscriptionManager]
        TM -->|Write .sdp| FS[(Local Filesystem)]
        
        subgraph "Process Per Producer"
            FF1[ffmpeg: Decode Opus]
            AC[AudioChunker: 4s Buffer]
            RMS[RMS Silence Gate]
        end

        TM --> FF1
        FF1 -->|Raw PCM| AC
        AC --> RMS
        
        subgraph "Process Per Chunk"
            FF2[ffmpeg: Encode FLAC]
        end

        RMS -->|Non-Silent PCM| FF2
        FF2 -->|FLAC Buffer| AP[AssemblyAI Provider]
    end

    subgraph "Cloud"
        AP -->|HTTP POST| AAI(AssemblyAI Batch API)
        AAI -->|JSON Result| AP
    end

    subgraph "Egress"
        AP --> SSE(SSE Service)
        SSE -->|Transcription Event| UC
    end
```

## 3. Component Breakdown

| Component | Responsibility | Technology |
| :--- | :--- | :--- |
| **WebRTC Transport** | Media ingestion and routing | Mediasoup (SFU) |
| **TranscriptionManager** | Orchestrates transport to media processor | Node.js |
| **Media Processor** | Decodes RTP stream to raw PCM | ffmpeg (Child Process) |
| **AudioChunker** | Time-based buffering (4s) and RMS gating | Node.js Writable Stream |
| **Audio Encoder** | Transcodes PCM to FLAC for API ingestion | ffmpeg (Ephemeral Process) |
| **Transcription Provider**| Cloud API communication | AssemblyAI SDK (HTTP Batch) |
| **Egress Transport** | Real-time text delivery to clients | Server-Sent Events (SSE) |

## 4. Strengths
- **Decoupled Provider Interface:** The use of a `TranscriptionProvider` interface allows for swapping AssemblyAI with other providers (Deepgram, Whisper) without refactoring the management logic.
- **Cost/Bandwidth Efficiency:** The RMS-based silence detector prevents wasted API calls and egress bandwidth for silent participants.
- **SSE for Egress:** A robust choice for real-time text delivery that avoids the complexity of bidirectional WebSockets for a unidirectional data flow.

## 5. Weaknesses (Critical Risks)
- **Process Overload:** Spawning an `ffmpeg` child process for *every 4-second chunk* of audio across all active participants is unsustainable. It introduces massive CPU overhead and context-switching latency.
- **High-Latency Loop:** Using the AssemblyAI **Batch API** via HTTP POST for small chunks introduces significant overhead (Upload -> Queue -> Process -> Return). This typically results in a 3-5 second delay.
- **Fragile State Management:** Relying on the local filesystem for SDP files is an anti-pattern in containerized environments. It complicates horizontal scaling and leaves orphaned files on process crashes.
- **Primitive VAD:** RMS (Root Mean Square) volume detection is easily fooled by background noise, leading to "false positive" transcriptions that waste API tokens.

## 6. Recommendations

### Immediate (Low Effort)
- **Switch to Streaming API:** Migrate from AssemblyAI's Batch API to their **Real-Time WebSocket API**. This allows for streaming audio directly from the first `ffmpeg` process, eliminating the `AudioChunker`, the second `ffmpeg` process, and the HTTP overhead.

### Strategic (High Performance)
- **Go-based Media Worker:** Move the audio processing logic to a dedicated microservice written in **Go (using Pion WebRTC)**. Go can handle hundreds of concurrent media streams with goroutines, perform in-memory decoding via CGo/libopus, and maintain persistent connections to transcription providers without shell-process overhead.
- **Neural VAD:** Replace RMS with a robust Voice Activity Detector like **Silero VAD** (WASM/Python) to significantly improve transcription quality in noisy environments.
- **Local Transcription:** For maximum privacy and zero cost, investigate a dedicated **Rust worker using whisper.cpp**. This would allow transcription to happen on-premise (local cluster) rather than leaking audio data to third-party APIs.
