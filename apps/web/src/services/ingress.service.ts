import axios from 'axios';
import { AuthService } from './auth.service';

export type IngressType = 'transcript' | 'physical' | 'emotion' | 'telemetry';

export class IngressService {
  private lobbyId: string;

  constructor(lobbyId: string) {
    this.lobbyId = lobbyId;
  }

  /**
   * Sends metadata/telemetry to the backend ingress route.
   */
  async sendTelemetry(type: IngressType, content: any): Promise<void> {
    const token = AuthService.getToken();
    if (!token) return;

    try {
      await axios.post(
        `/api/v1/ingress/lobby/${this.lobbyId}/telemetry`,
        { type, content },
        { headers: { Authorization: `Bearer ${token}` } }
      );
    } catch (error) {
      console.error('Failed to send telemetry', { 
        error, 
        lobbyId: this.lobbyId, 
        type 
      });
    }
  }
}
