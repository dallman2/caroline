# OAuth Callback URL Update Runbook

**Prerequisite**: The production TLS cert must be `READY: True` before updating callbacks.
Verify: `kubectl -n caroline get certificate caroline-tls` shows `READY: True`.

## Google OAuth

1. Go to [Google Cloud Console → APIs & Services → Credentials](https://console.cloud.google.com/apis/credentials)
2. Select the **Caroline** OAuth 2.0 Client ID
3. Under **Authorized redirect URIs**, add:
   ```
   https://caroline.<NODE_PUBLIC_IP>.sslip.io/auth/google/callback
   ```
4. Keep the existing `http://localhost:5050/auth/google/callback` entry for local dev
5. Click **Save**

## GitHub OAuth

1. Go to [GitHub Settings → Developer settings → OAuth Apps](https://github.com/settings/developers)
2. Select the **Caroline** OAuth App
3. Under **Authorization callback URL**, add:
   ```
   https://caroline.<NODE_PUBLIC_IP>.sslip.io/auth/github/callback
   ```
4. Keep the existing `http://localhost:5050/auth/github/callback` entry for local dev
5. Click **Update application**

## Verification

From an external host with a browser:
1. Navigate to `https://caroline.<NODE_PUBLIC_IP>.sslip.io`
2. Click **Sign in with Google** — must complete the OAuth round trip and land back on the canvas
3. Click **Sign in with GitHub** — same

From the cluster:
```bash
kubectl -n caroline logs deploy/caroline-backend | grep -i oauth
```
Should show successful callback logs with `user_id` and `lobby_id` correlation metadata.
