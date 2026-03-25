import axios from 'axios';
import { createLogger } from '../utils/logger.js';

const logger = createLogger({ module: 'zoho-token-manager' });

/**
 * Manages Zoho OAuth2 access tokens with automatic refresh.
 *
 * Two modes:
 *   1. **Refresh-token mode** – provide clientId, clientSecret, refreshToken.
 *      The manager will automatically obtain (and renew) short-lived access tokens.
 *   2. **Static-token mode** – provide a pre-existing accessToken.
 *      Useful for local dev / Self Client tokens.  No auto-refresh.
 *
 * The singleton is initialised once at startup via `zohoTokenManager.init()`.
 */

interface TokenState {
  accessToken: string;
  /** epoch-ms when the current token expires (with a safety margin) */
  expiresAt: number;
}

export class ZohoTokenManager {
  private clientId?: string;
  private clientSecret?: string;
  private refreshToken?: string;
  /** Zoho accounts domain – defaults to accounts.zoho.com (US DC) */
  private accountsUrl: string = 'https://accounts.zoho.com';

  private tokenState: TokenState | null = null;
  /** Guard against concurrent refresh calls */
  private refreshPromise: Promise<string> | null = null;

  /**
   * Initialise the token manager.
   *
   * @param opts.clientId      Zoho OAuth client ID
   * @param opts.clientSecret  Zoho OAuth client secret
   * @param opts.refreshToken  Zoho OAuth refresh token (long-lived)
   * @param opts.accessToken   Pre-existing access token (optional, for static mode)
   * @param opts.accountsUrl   Zoho accounts domain (default: https://accounts.zoho.com)
   */
  init(opts: {
    clientId?: string;
    clientSecret?: string;
    refreshToken?: string;
    accessToken?: string;
    accountsUrl?: string;
  }): void {
    this.accountsUrl = opts.accountsUrl ?? 'https://accounts.zoho.com';

    if (opts.clientId && opts.clientSecret && opts.refreshToken) {
      // Refresh-token mode
      this.clientId = opts.clientId;
      this.clientSecret = opts.clientSecret;
      this.refreshToken = opts.refreshToken;

      // If a static access token was ALSO provided, seed it (avoids a refresh on first request)
      if (opts.accessToken) {
        this.tokenState = {
          accessToken: opts.accessToken,
          // Assume it might be valid for 50 more minutes (conservative)
          expiresAt: Date.now() + 50 * 60 * 1000,
        };
      }

      logger.info('Token manager initialised in refresh-token mode');
    } else if (opts.accessToken) {
      // Static-token mode – token never auto-refreshes
      this.tokenState = {
        accessToken: opts.accessToken,
        expiresAt: Number.MAX_SAFE_INTEGER, // never expires in-app
      };
      logger.info('Token manager initialised in static-token mode');
    } else {
      throw new Error(
        'ZohoTokenManager: must provide either (clientId + clientSecret + refreshToken) or accessToken'
      );
    }
  }

  /**
   * Return a valid access token, refreshing first if necessary.
   * Safe to call concurrently – only one refresh will execute at a time.
   */
  async getAccessToken(): Promise<string> {
    // Fast path: token still valid (with 2-minute safety margin)
    if (this.tokenState && Date.now() < this.tokenState.expiresAt - 2 * 60 * 1000) {
      return this.tokenState.accessToken;
    }

    // Need to refresh
    if (!this.clientId || !this.clientSecret || !this.refreshToken) {
      // Static mode – can't refresh
      if (this.tokenState) {
        logger.warn('Static access token may be expired; no refresh token configured');
        return this.tokenState.accessToken;
      }
      throw new Error('No access token available and no refresh credentials configured');
    }

    // Coalesce concurrent callers into a single refresh
    if (!this.refreshPromise) {
      this.refreshPromise = this.doRefresh().finally(() => {
        this.refreshPromise = null;
      });
    }
    return this.refreshPromise;
  }

  /** Whether the manager was initialised with refresh-token credentials */
  get canRefresh(): boolean {
    return Boolean(this.clientId && this.clientSecret && this.refreshToken);
  }

  /** Return the current token (may be stale) without triggering a refresh */
  get currentToken(): string | undefined {
    return this.tokenState?.accessToken;
  }

  // ── Private ───────────────────────────────────────────────────

  private async doRefresh(): Promise<string> {
    logger.info('Refreshing Zoho OAuth access token …');

    try {
      const response = await axios.post(
        `${this.accountsUrl}/oauth/v2/token`,
        null, // body goes as URL-encoded params
        {
          params: {
            refresh_token: this.refreshToken,
            client_id: this.clientId,
            client_secret: this.clientSecret,
            grant_type: 'refresh_token',
          },
          timeout: 15000,
        }
      );

      const { access_token, expires_in } = response.data;

      if (!access_token) {
        logger.error({ data: response.data }, 'Zoho token refresh response missing access_token');
        throw new Error('Token refresh failed: no access_token in response');
      }

      const expiresInMs = (expires_in ?? 3600) * 1000; // default 1 h

      this.tokenState = {
        accessToken: access_token,
        expiresAt: Date.now() + expiresInMs,
      };

      logger.info(
        { expiresIn: expires_in ?? 3600 },
        'Zoho access token refreshed successfully'
      );

      return access_token;
    } catch (error: any) {
      const msg = error?.response?.data || error.message;
      logger.error({ error: msg }, 'Failed to refresh Zoho access token');
      throw new Error(`Zoho token refresh failed: ${JSON.stringify(msg)}`);
    }
  }
}

/** Global singleton – call `zohoTokenManager.init(…)` once at startup */
export const zohoTokenManager = new ZohoTokenManager();
