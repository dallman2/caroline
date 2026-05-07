import { apiClient } from './api.client';

export type IngressType = 'transcript' | 'physical' | 'emotion' | 'telemetry';

export class IngressService {
  private lobbyId: string;

  constructor(lobbyId: string) {
    this.lobbyId = lobbyId;
  }

  /**
   * Sends metadata/telemetry to the backend ingress route.
   */
  async sendTelemetry(type: IngressType, content: unknown): Promise<void> {
    try {
      await apiClient('/api/v1/ingress/lobby/:id/telemetry', {
        method: 'POST',
        params: { id: this.lobbyId },
        body: { type, content }
      });
    } catch (error) {
      console.error('Failed to send telemetry', { 
        error, 
        lobbyId: this.lobbyId, 
        type 
      });
    }
  }
}
