import axios from 'axios';
import { expect, test, vi } from 'vitest';
import { IngressService } from './ingress.service';

vi.mock('axios');
vi.mock('./auth.service', () => ({
  AuthService: {
    getToken: vi.fn(() => 'test-token')
  }
}));

test('IngressService.sendTelemetry sends data via axios', async () => {
  const service = new IngressService('test-lobby');
  const mockPost = vi.mocked(axios.post);
  mockPost.mockResolvedValue({ status: 202 });

  await service.sendTelemetry('telemetry', { foo: 'bar' });

  expect(mockPost).toHaveBeenCalledWith(
    '/api/v1/ingress/lobby/test-lobby/telemetry',
    { type: 'telemetry', content: { foo: 'bar' } },
    { headers: { Authorization: 'Bearer test-token' } }
  );
});
