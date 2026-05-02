# Sprint 3.3: Whisper Integration (Retrograde)

## Status: Completed (Functional but Unstable)
This sprint established the technical foundation for on-device AI transcription using WebGPU and Transformers.js.

### Accomplishments
1.  **WebGPU Pipeline**: Successfully implemented `transformers.js` v3 integration with `fp16` precision, enabling hardware-accelerated inference in the browser.
2.  **AudioWorklet Architecture**: Built a high-performance 16kHz audio capture pipeline with a 125ms update frequency for real-time responsiveness.
3.  **Rolling Buffer Engine**: Implemented a 12-second rolling audio buffer in a dedicated Web Worker to provide Whisper with temporal context.
4.  **Streaming Finalization**: Developed a "stable-chunk" detection algorithm to stream finalized text to the backend while maintaining live interim updates in the UI.
5.  **UI Feedback**: Added a real-time RMS-based dBu volume meter and model download progress tracking.

### Technical Challenges & Findings
-   **Hallucination Loops**: The model frequently gets stuck in repetitive loops ("and and and...", "Thank you...") when processing low-signal or noisy audio.
-   **Inference Latency**: On some hardware, 12s inference exceeds 1s capture windows, leading to queue saturation without deterministic locking.
-   **Noise Sensitivity**: The current `whisper-small` model is overly sensitive to background noise (fans, hum), even with RMS gating and DC-offset removal.

---

# Sprint 3.4: Alternative Transcription Pipelines

## Objective
Investigate, implement, and benchmark alternative on-device transcription strategies to replace or augment the current Whisper WebGPU implementation.

## Detailed Work Items

### 1. Research & Discovery
- [ ] **Whisper Turbo/Quantized**: Evaluate `whisper-base.en` and `whisper-tiny.en` for lower latency/hallucination risk.
- [ ] **Web Speech API Upgrade**: Investigate leveraging the native browser engine as a primary source for specific browsers (e.g., Chrome/Safari) which might be more stable.
- [ ] **Mediapipe/TensorFlow.js**: Research Google's Speech-to-Text alternatives for WASM/WebGPU.
- [ ] **AssemblyAI/Deepgram (Hybrid)**: Research lightweight local VAD + Streaming Cloud API as a "Tier 1.5" alternative.

### 2. Multi-Variant Harness (A/B/C/N Testing)
- [ ] **Variant Engine**: Refactor `TranscriptionService` to support multiple swappable "Engines".
- [ ] **Side-by-Side Mode**: Create a hidden "Debug Dashboard" that runs 2+ engines simultaneously for real-time accuracy comparison.
- [ ] **Metric Collection**: Track Word Error Rate (WER) and Hallucination Count per engine in the backend.

### 3. Advanced Pre-Processing
- [ ] **Speex/RNNoise WASM**: Integrate a true noise suppression library before sending audio to the worker.
- [ ] **Voice Activity Detection (VAD) Library**: Replace simple RMS gating with a robust silero-vad or similar WASM implementation.

### 4. Implementation & Validation
- [ ] **Variant Selection UI**: Allow developers/users to toggle between engines in the sidebar.
- [ ] **Benchmark Report**: Document the performance (latency vs. accuracy) of each variant.
