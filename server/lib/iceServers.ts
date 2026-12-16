import { createHmac } from 'node:crypto';

export interface IceServer {
  urls: string[];
  username?: string;
  credential?: string;
}

export interface IceConfig {
  stunUrls: string[];
  turnUrls: string[];
  /** coturn `static-auth-secret`: short-lived credentials are derived per user. */
  turnSecret?: string;
  /** Fixed TURN credentials, when the TURN server has no shared secret. */
  turnUsername?: string;
  turnCredential?: string;
}

/** Long enough for a call, short enough that a leaked credential soon stops working. */
export const TURN_CREDENTIAL_TTL_SECONDS = 12 * 60 * 60;

/**
 * STUN finds the public address; TURN relays the media when a direct connection is
 * impossible (symmetric NAT on many mobile and corporate networks).
 */
export function iceServersFor(config: IceConfig, userId: string, now = Date.now()): IceServer[] {
  const servers: IceServer[] = [];
  if (config.stunUrls.length > 0) servers.push({ urls: config.stunUrls });
  if (config.turnUrls.length === 0) return servers;

  if (config.turnSecret) {
    // coturn's REST API scheme: "<expiry>:<user>", signed with HMAC-SHA1 of the secret
    const username = `${Math.floor(now / 1000) + TURN_CREDENTIAL_TTL_SECONDS}:${userId}`;
    const credential = createHmac('sha1', config.turnSecret).update(username).digest('base64');
    servers.push({ urls: config.turnUrls, username, credential });
  } else if (config.turnUsername && config.turnCredential) {
    servers.push({
      urls: config.turnUrls,
      username: config.turnUsername,
      credential: config.turnCredential
    });
  }
  return servers;
}
