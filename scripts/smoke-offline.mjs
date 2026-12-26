// Opens the built web app once, then again without a network: it must still start.
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { preview } from 'vite';
import WebSocket from 'ws';

const url = 'http://127.0.0.1:4174/';
const server = await preview({ preview: { host: '127.0.0.1', port: 4174, strictPort: true } });
const profile = await mkdtemp(join(tmpdir(), 'argmap-offline-'));
const browser = spawn('google-chrome', ['--headless', '--no-first-run', '--disable-background-networking', '--disable-dev-shm-usage',
  '--remote-debugging-port=9223', '--user-data-dir=' + profile, url], { stdio: 'ignore' });
let socket;
async function until(what, check) {
  for (let i = 0; i < 150; i++) {
    const result = await check().catch(() => false);
    if (result) return result;
    await delay(100);
  }
  throw Error('Timed out waiting for ' + what);
}
try {
  const page = await until('Chrome', async () => (await (await fetch('http://127.0.0.1:9223/json/list')).json()).find((p) => p.type === 'page' && p.url === url));
  socket = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.once('open', resolve); socket.once('error', reject); });
  let seq = 0;
  const waiting = new Map();
  socket.on('message', (data) => { const m = JSON.parse(data.toString()); waiting.get(m.id)?.(m); waiting.delete(m.id); });
  const send = (method, params = {}) => new Promise((resolve) => { waiting.set(++seq, resolve); socket.send(JSON.stringify({ id: seq, method, params })); });
  const evaluate = async (expression) => (await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result?.result?.value;
  await until('the app', () => evaluate('!!window.argmapEditor'));
  await until('the offline copy', () => evaluate('navigator.serviceWorker.getRegistration().then((r) => r?.active?.state === "activated")'));
  // Stop the server for real, so nothing can come from it.
  server.httpServer.closeAllConnections();
  await new Promise((resolve) => server.httpServer.close(resolve));
  await evaluate('window.before = true');
  await send('Page.reload');
  await until('the app without a network', () => evaluate('!window.before && !!window.argmapEditor && !!document.querySelector(".canvas .claim")'));
  console.log('Chrome passed: the web app opens again with the server gone');
} finally {
  socket?.close();
  const closed = new Promise((resolve) => browser.once('close', resolve));
  browser.kill();
  await closed;
  if (server.httpServer.listening) await new Promise((resolve) => server.httpServer.close(resolve));
  await rm(profile, { recursive: true, force: true, maxRetries: 8, retryDelay: 120 });
}
