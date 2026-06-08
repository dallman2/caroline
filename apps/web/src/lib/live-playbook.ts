export interface LivePlaybookStep {
  tool: string;
  description?: string;
  params?: Record<string, unknown>;
  expect?: Record<string, unknown>;
  expectContains?: Record<string, unknown>;
  poll?: {
    intervalMs: number;
    timeoutMs: number;
  };
}

export interface LivePlaybookDefinition {
  name: string;
  description: string;
  steps: LivePlaybookStep[];
}

export interface ParticipantSteps {
  name: string;
  email: string;
  userId: string;
  /** OAuth provider for this participant (only used when auth.methods includes 'oauth'). */
  authprovider?: 'google' | 'github';
  /** Auth-specific setup steps (e.g. authenticate tool). Agent executes before `steps`. JWT mode skips these. */
  preAuthSteps?: LivePlaybookStep[];
  steps: LivePlaybookStep[];
}

export interface MultiParticipantPlaybookAuthJWT {
  description: string;
  /** Environment variable that holds the JWT signing secret (default: caroline-local-secret). */
  secretEnv: string;
  /** localStorage key where the token must be set before navigating to the app. */
  tokenKey: string;
  /** JWT payload: each participant's userId (sub) and email are signed with the secret. */
  tokenPayload: 'sub=userId, email=email';
  /** How the agent should perform authentication before executing participant steps. */
  instructions: string;
}

export interface MultiParticipantPlaybookAuthOAuth {
  description: string;
  /** OAuth providers used by participants (e.g. "google + github" cross-provider). */
  providers: string;
  /** How the agent should execute preAuthSteps: invoke authenticate tool, follow OAuth redirect. */
  instructions: string;
}

export interface MultiParticipantPlaybookAuth {
  /** Auth methods the agent can choose from. Agent picks based on available credentials. */
  methods: Array<'jwt' | 'oauth'>;
  jwt?: MultiParticipantPlaybookAuthJWT;
  oauth?: MultiParticipantPlaybookAuthOAuth;
}

export interface LivePlaybookDOMCheck {
  description: string;
  /** CSS selector to query in the page DOM. */
  selector: string;
  /** Subset of properties to match against the found element (e.g. { tagName: 'VIDEO', paused: false }). */
  expectContains?: Record<string, unknown>;
}

export interface MultiParticipantPlaybookDefinition {
  name: string;
  description: string;
  auth: MultiParticipantPlaybookAuth;
  participants: ParticipantSteps[];
  crossValidation: {
    description: string;
    context: string;
    steps: LivePlaybookStep[];
    /** Optional DOM-level checks the agent performs after tool steps (e.g. verify video tile rendered). */
    domChecks?: LivePlaybookDOMCheck[];
  };
}
