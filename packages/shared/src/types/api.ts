import type { User } from './user';

/**
 * Statically extract parameter names (like :id) from a route string.
 */
export type ExtractRouteParams<T extends string> =
  T extends `${string}:${infer Param}/${infer Rest}`
    ? { [K in Param | keyof ExtractRouteParams<Rest>]: string }
    : T extends `${string}:${infer Param}`
    ? { [K in Param]: string }
    : Record<string, never>;

/**
 * The central contract defining our API surfaces.
 */
export interface ApiContract {
  '/auth/me': {
    GET: {
      response: User;
    };
  };

  '/api/v1/lobby': {
    GET: {
      response: Array<{
        id: string;
        name: string;
        createdAt: string;
      }>;
    };
    POST: {
      body: { name?: string };
      response: {
        id: string;
        name: string;
        createdAt: string;
      };
    };
  };

  '/api/v1/lobby/:id': {
    DELETE: {
      response: void;
    };
  };

  '/api/v1/lobby/:id/join': {
    POST: {
      response: {
        status: string;
        lobbyId: string;
      };
    };
  };

  '/api/v1/lobby/:id/stream': {
    POST: {
      body: unknown; // Metadata to append
      response: {
        status: 'accepted';
        lobby_id: string;
      };
    };
  };

  '/api/v1/lobby/:id/buffer': {
    GET: {
      query: { windowMs?: number };
      response: {
        lobby_id: string;
        windowMs: number;
        count: number;
        data: unknown[];
      };
    };
  };

  '/api/v1/ingress/lobby/:id/telemetry': {
    POST: {
      body: {
        type: string;
        content: unknown;
      };
      response: { status: 'accepted' };
    };
  };

  '/api/v1/sync/lobby/:id/sync': {
    POST: {
      body: { message: string }; // base64 encoded binary
      response: void;
    };
  };

  // --- Mute API ---
  '/api/v1/lobby/:id/mute': {
    POST: {
      body: Record<string, never>;
      response: {
        status: string;
        initiator: string;
      };
    };
  };

  '/api/v1/lobby/:id/unmute': {
    POST: {
      body: { action: 'request' | 'consent' };
      response: {
        status: string;
        consented: string[];
        remaining: string[];
      };
    };
  };

  '/api/v1/lobby/:id/mute/status': {
    GET: {
      response: {
        muted: boolean;
        awaitingConsent: boolean;
        initiatorId: string;
        consentedUserIds: string[];
        pendingUserIds: string[];
      };
    };
  };

  // --- Audio Worker API (Internal) ---
  '/transcribe/start': {
    POST: {
      body: {
        lobbyId: string;
        producerId: string;
        participantId: string;
        rtpParameters: unknown;
      };
      response: {
        ip: string;
        port: number;
      };
    };
  };

  '/transcribe/stop': {
    POST: {
      body: {
        producerId: string;
      };
      response: {
        success: boolean;
      };
    };
  };
}

export type ApiRoute = keyof ApiContract;

export type ApiMethod<R extends ApiRoute> = keyof ApiContract[R] & string;

export type ApiRequest<R extends ApiRoute, M extends ApiMethod<R>> = ApiContract[R][M];

export type ApiResponse<R extends ApiRoute, M extends ApiMethod<R>> = 
  ApiRequest<R, M> extends { response: infer Res } ? Res : never;

export type ApiBody<R extends ApiRoute, M extends ApiMethod<R>> = 
  ApiRequest<R, M> extends { body: infer Body } ? Body : never;

export type ApiQuery<R extends ApiRoute, M extends ApiMethod<R>> = 
  ApiRequest<R, M> extends { query: infer Query } ? Query : never;
