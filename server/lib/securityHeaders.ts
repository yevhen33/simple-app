import helmet from 'helmet';
import type { RequestHandler } from 'express';

/** PeerJS cloud signalling server used by the video calls (`new Peer()` without options). */
const PEERJS_HOST = '0.peerjs.com';

/**
 * The client builds pages with innerHTML and escapes by hand; the CSP is the
 * safety net if an escape is ever missed: no inline scripts, no foreign script hosts.
 */
export function securityHeaders({ hsts }: { hsts: boolean }): RequestHandler {
  return helmet({
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        // Google Fonts stylesheet; styles set from scripts (element.style) are not affected
        styleSrc: ["'self'", 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com'],
        // data: is the preview of a photo picked for upload (FileReader)
        imgSrc: ["'self'", 'data:', 'blob:'],
        mediaSrc: ["'self'", 'blob:', 'mediastream:'],
        // 'self' covers the API and the socket.io websocket on the same origin
        connectSrc: ["'self'", `https://${PEERJS_HOST}`, `wss://${PEERJS_HOST}`],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
        frameAncestors: ["'none'"]
      }
    },
    // Browsers remember HSTS per host: sending it from localhost would break plain-http dev servers
    strictTransportSecurity: hsts ? { maxAge: 180 * 24 * 60 * 60 } : false
  });
}
