import { definePlaybook, td } from './playbook-runner';

definePlaybook({
  name: 'Auth & Session',
  description: 'Authenticate with the facility and terminate the session',
  tools: [
    {
      name: 'authenticate',
      description: 'Authenticate with the Caroline facility via OAuth',
      inputSchema: {
        type: 'object',
        properties: {
          authprovider: { type: 'string', description: 'OAuth provider (google or github)' },
        },
      },
      execute: (input: Record<string, unknown>) => {
        const provider = (input.authprovider as string) || 'google';
        return { success: true, message: `Authenticated via ${provider}` };
      },
    },
    {
      name: 'terminate_session',
      description: td('terminate_session').description,
      inputSchema: td('terminate_session').inputSchema,
      execute: () => {
        return { success: true, message: 'Session terminated' };
      },
    },
  ],
  steps: [
    {
      tool: 'authenticate',
      description: 'Log in via Google OAuth',
      params: { authprovider: 'google' },
      expectContains: { success: true },
    },
    {
      tool: 'authenticate',
      description: 'Log in via GitHub OAuth',
      params: { authprovider: 'github' },
      expectContains: { success: true },
    },
    {
      tool: 'terminate_session',
      description: 'Terminate the session',
      expect: { success: true, message: 'Session terminated' },
    },
  ],
});
