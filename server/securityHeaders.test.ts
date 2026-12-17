import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import supertest from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from './app.ts';
import { setupTestApp, testSession } from './test/setup.ts';

const app = setupTestApp();
let clientDir: string;

beforeAll(async () => {
  clientDir = await mkdtemp(path.join(tmpdir(), 'simple-app-client-'));
  await writeFile(path.join(clientDir, 'index.html'), '<!doctype html><title>t</title>');
});

afterAll(async () => {
  await rm(clientDir, { recursive: true, force: true });
});

function csp(header: string | undefined): Map<string, string> {
  return new Map(
    (header ?? '')
      .split(';')
      .map(part => part.trim().split(/\s+/))
      .filter(([name]) => name)
      .map(([name, ...values]) => [name as string, values.join(' ')])
  );
}

describe('security headers', () => {
  it('sends a CSP that allows only own scripts', async () => {
    const res = await app.request.get('/api/me');
    const policy = csp(res.headers['content-security-policy']);

    expect(policy.get('script-src')).toBe("'self'");
    expect(policy.get('default-src')).toBe("'self'");
    expect(policy.get('object-src')).toBe("'none'");
    expect(policy.get('frame-ancestors')).toBe("'none'");
    expect(policy.get('connect-src')).toBe("'self'");
    expect(policy.get('media-src')).toContain('mediastream:');
    expect(policy.get('style-src')).not.toContain('unsafe-inline');
  });

  it('allows no other origins: fonts and styles come from the app itself', async () => {
    const res = await app.request.get('/api/me');
    const header = String(res.headers['content-security-policy']);
    const policy = csp(header);

    expect(policy.get('style-src')).toBe("'self'");
    expect(policy.get('font-src')).toBe("'self'");
    expect(header).not.toMatch(/https?:\/\//);
  });

  it('sets nosniff and hides X-Powered-By, on API and page responses alike', async () => {
    const withClient = supertest(
      createApp({ uploadsDir: app.uploadsDir, clientDir, sessionMiddleware: testSession() })
    );
    for (const res of [await app.request.get('/api/me'), await withClient.get('/feed')]) {
      expect(res.headers['x-content-type-options']).toBe('nosniff');
      expect(res.headers['x-powered-by']).toBeUndefined();
      expect(res.headers['content-security-policy']).toBeDefined();
    }
  });

  it('sends HSTS only when asked to (production behind HTTPS)', async () => {
    expect((await app.request.get('/api/me')).headers['strict-transport-security']).toBeUndefined();

    const production = supertest(
      createApp({ uploadsDir: app.uploadsDir, sessionMiddleware: testSession(), hsts: true })
    );
    const res = await production.get('/api/me');
    expect(res.headers['strict-transport-security']).toMatch(/max-age=15552000/);
  });
});
