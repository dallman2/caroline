import { useCallback, useEffect, useMemo } from 'react';
import { IngressService, type IngressType } from '../services/ingress.service';

/**
 * Hook to manage ambient data ingress (telemetry, state, etc).
 */
export function useAmbientIngress(lobbyId: string) {
  const ingressService = useMemo(() => new IngressService(lobbyId), [lobbyId]);

  useEffect(() => {
    // Basic telemetry heartbeat
    const interval = setInterval(() => {
      ingressService.sendTelemetry('telemetry', {
        active: true,
        userAgent: navigator.userAgent,
        screenSize: {
          width: window.innerWidth,
          height: window.innerHeight
        }
      });
    }, 15000); // Heartbeat every 15 seconds

    return () => clearInterval(interval);
  }, [ingressService]);

  const sendAmbient = useCallback((type: IngressType, content: unknown) => {
    ingressService.sendTelemetry(type, content);
  }, [ingressService]);

  return { sendAmbient };
}
