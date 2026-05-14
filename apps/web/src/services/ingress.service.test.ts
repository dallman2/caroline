import { expect, test, vi } from 'vitest';
import { IngressService } from './ingress.service';
import { apiClient } from './api.client';

vi.mock('./api.client');
vi.mock('./auth.service', () => ({
  AuthService: {
    getToken: vi.fn(() => 'test-token')
  }
}));

test('IngressService.sendTelemetry sends data via apiClient', async () => {
  const service = new IngressService('test-lobby');
  vi.mocked(apiClient).mockResolvedValue(undefined);

  await service.sendTelemetry('telemetry', { foo: 'bar' });

  expect(apiClient).toHaveBeenCalledWith(
    '/api/v1/ingress/lobby/:id/telemetry',
    {
      method: 'POST',
      params: { id: 'test-lobby' },
      body: { type: 'telemetry', content: { foo: 'bar' } }
    }
  );
});
