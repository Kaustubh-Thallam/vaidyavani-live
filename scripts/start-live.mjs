#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const apiEntry = path.join(rootDir, 'apps', 'api', 'dist', 'server.js');
const envPath = path.join(rootDir, '.env');

function loadEnvMap(filePath) {
  const map = {};
  if (!fs.existsSync(filePath)) return map;
  for (const line of fs.readFileSync(filePath, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    const k = trimmed.slice(0, eq).trim();
    let v = trimmed.slice(eq + 1).trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
      v = v.slice(1, -1);
    }
    map[k] = v;
  }
  return map;
}

function findCloudflared() {
  const candidates = [
    process.env.CLOUDFLARED_BIN,
    process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Microsoft', 'WinGet', 'Links', 'cloudflared.exe'),
    process.env.USERPROFILE && path.join(process.env.USERPROFILE, '.local', 'bin', 'cloudflared.exe'),
    'C:\\Program Files (x86)\\cloudflared\\cloudflared.exe',
    'C:\\Program Files\\cloudflared\\cloudflared.exe',
    'cloudflared',
  ].filter(Boolean);
  return candidates.find((c) => c === 'cloudflared' || fs.existsSync(c)) || 'cloudflared';
}

function startQuickTunnel(port, binPath) {
  return new Promise((resolve) => {
    let settled = false;
    const proc = spawn(binPath, ['tunnel', '--no-autoupdate', '--url', `http://localhost:${port}`], {
      cwd: rootDir,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });

    const onOutput = (chunk) => {
      const text = chunk.toString('utf8');
      const match = text.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/i);
      if (match && !settled) {
        settled = true;
        clearTimeout(timer);
        resolve({ proc, url: match[0] });
      }
    };

    proc.stdout?.on('data', onOutput);
    proc.stderr?.on('data', onOutput);
    proc.on('error', () => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve({ proc: null, url: '' });
      }
    });

    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve({ proc, url: '' });
      }
    }, 15_000);
  });
}

async function main() {
  if (!fs.existsSync(apiEntry)) {
    console.error('[dev:live] Missing apps/api/dist/server.js. Run "pnpm build" first.');
    process.exit(1);
  }

  const fileEnv = loadEnvMap(envPath);
  const env = { ...fileEnv, ...process.env };
  const port = env.PORT || '4000';
  const configuredPublic = (env.PUBLIC_BASE_URL || '').trim();
  const isFixedPublicUrl = configuredPublic.startsWith('https://') && configuredPublic.toLowerCase() !== 'auto';
  const tunnelToken = (env.CLOUDFLARE_TUNNEL_TOKEN || '').trim();
  const cloudflared = findCloudflared();

  let tunnelProc = null;
  let resolvedPublicUrl = isFixedPublicUrl ? configuredPublic.replace(/\/+$/, '') : '';

  if (tunnelToken) {
    console.log('[dev:live] Starting permanent Cloudflare Named Tunnel via CLOUDFLARE_TUNNEL_TOKEN...');
    tunnelProc = spawn(cloudflared, ['tunnel', '--no-autoupdate', 'run', '--token', tunnelToken], {
      cwd: rootDir,
      stdio: ['ignore', 'inherit', 'inherit'],
      windowsHide: true,
    });
  } else if (!resolvedPublicUrl) {
    console.log(`[dev:live] Opening HTTPS quick-tunnel for http://localhost:${port} (set CLOUDFLARE_TUNNEL_TOKEN + permanent PUBLIC_BASE_URL for fixed domain)...`);
    const tunnel = await startQuickTunnel(port, cloudflared);
    tunnelProc = tunnel.proc;
    resolvedPublicUrl = tunnel.url;
    if (resolvedPublicUrl) {
      console.log(`[dev:live] Live HTTPS Origin -> ${resolvedPublicUrl}`);
      console.log(`[dev:live] Single-origin Mobile App -> ${resolvedPublicUrl}/mobile`);
      console.log(`[dev:live] E2E Simulation -> ${resolvedPublicUrl}/simulation`);
    } else {
      console.warn('[dev:live] Tunnel URL did not resolve within 15s; falling back to local origin.');
    }
  }

  const apiEnv = { ...process.env };
  if (resolvedPublicUrl) {
    apiEnv.PUBLIC_BASE_URL = resolvedPublicUrl;
  }

  const apiProc = spawn(process.execPath, [apiEntry], {
    cwd: rootDir,
    env: apiEnv,
    stdio: 'inherit',
    windowsHide: true,
  });

  const shutdown = (signal = 'SIGTERM') => {
    try { apiProc.kill(signal); } catch { /* ignore */ }
    try { tunnelProc?.kill(signal); } catch { /* ignore */ }
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  apiProc.on('exit', (code) => {
    try { tunnelProc?.kill('SIGTERM'); } catch { /* ignore */ }
    process.exit(code ?? 0);
  });
}

main().catch((err) => {
  console.error('[dev:live] Fatal error:', err);
  process.exit(1);
});
