import { logger } from '@caroline/shared';
import { apiClient } from './api.client';

export type IngressType = 'transcript' | 'physical' | 'emotion' | 'telemetry';

export class IngressService {
  private lobbyId: string;

  constructor(lobbyId: string) {
    this.lobbyId = lobbyId;
  }

  async sendTelemetry(type: IngressType, content: unknown): Promise<void> {
    try {
      await apiClient('/api/v1/ingress/lobby/:id/telemetry', {
        method: 'POST',
        params: { id: this.lobbyId },
        body: { type, content }
      });
    } catch (err) {
      logger.error('Failed to send telemetry', {
        lobbyId: this.lobbyId,
        type,
        error: { message: err instanceof Error ? err.message : String(err) },
      });
    }
  }
}
