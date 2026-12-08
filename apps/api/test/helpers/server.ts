import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export interface ApiResult {
  status: number;
  // Response bodies are intentionally untyped JSON in black-box tests.
  data: any;
  headers: Headers;
}

export interface TestApi {
  baseUrl: string;
  call: (method: string, path: string, token?: string | null, body?: unknown, headers?: Record<string, string>) => Promise<ApiResult>;
  signIn: (email: string, password: string) => Promise<ApiResult>;
  stop: () => Promise<void>;
}

async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.listen(0, () => {
      const address = probe.address();
      probe.close(() => (address && typeof address === 'object' ? resolve(address.port) : reject(new Error('no port'))));
    });
  });
}

/** Boots the API on a free port with a temporary seeded database. */
export async function startTestApi(extraEnv: Record<string, string> = {}): Promise<TestApi> {
  const tempDir = mkdtempSync(join(tmpdir(), 'staydesk-api-'));
  const port = await freePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const server: ChildProcess = spawn(process.execPath, ['--experimental-strip-types', 'apps/api/index.ts'], {
    env: {
      ...process.env,
      NODE_ENV: 'development',
      PORT: String(port),
      JWT_SECRET: 'integration-test-secret-0123456789abcdef',
      DB_PATH: join(tempDir, 'api.db'),
      SEED_DEMO_DATA: 'true',
      AUTH_MAX_FAILED_ATTEMPTS: '50',
      ...extraEnv,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let serverOutput = '';
  server.stdout?.on('data', (chunk) => (serverOutput += chunk));
  server.stderr?.on('data', (chunk) => (serverOutput += chunk));

  let ready = false;
  for (let attempt = 0; attempt < 100 && !ready; attempt++) {
    try {
      ready = (await fetch(`${baseUrl}/api/health`)).ok;
    } catch {
      // Server is still starting.
    }
    if (!ready) await new Promise((resolve) => setTimeout(resolve, 150));
  }
  if (!ready) {
    server.kill();
    throw new Error(`API server did not start:\n${serverOutput}`);
  }

  const call: TestApi['call'] = async (method, path, token, body, headers = {}) => {
    const response = await fetch(baseUrl + path, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    let data: unknown = null;
    try {
      data = await response.json();
    } catch {
      // Binary responses (xlsx) have no JSON body.
    }
    return { status: response.status, data, headers: response.headers };
  };

  return {
    baseUrl,
    call,
    signIn: (email, password) => call('POST', '/api/auth/sign-in', null, { email, password }),
    stop: async () => {
      server.kill();
      await new Promise((resolve) => setTimeout(resolve, 300));
      rmSync(tempDir, { recursive: true, force: true });
    },
  };
}
