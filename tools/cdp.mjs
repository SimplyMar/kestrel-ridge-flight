// Development aid shared by the capture and smoke-test scripts: start the static server and a
// headless Chrome, and talk to the page over the DevTools protocol with Node's built-in WebSocket.
import { spawn } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = fileURLToPath(new URL('..', import.meta.url));
export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function openBrowser({ port = 8123, debugPort = 9339, chromePath = 'C:/Program Files/Google/Chrome/Application/chrome.exe', width = 1280, height = 720 } = {}) {
  const server = spawn(process.execPath, [join(root, 'serve.ts'), '--port', String(port)], { stdio: 'ignore' });
  const profile = join(root, '.tmp', `chrome-profile-${debugPort}`);
  rmSync(profile, { recursive: true, force: true });
  mkdirSync(profile, { recursive: true });
  const chrome = spawn(chromePath, [
    '--headless=new', `--remote-debugging-port=${debugPort}`, `--user-data-dir=${profile}`, `--window-size=${width},${height}`,
    '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--hide-scrollbars', '--mute-audio',
    '--no-first-run', '--no-default-browser-check', 'about:blank',
  ], { stdio: 'ignore' });

  let url = null;
  for (let attempt = 0; attempt < 60 && !url; attempt += 1) {
    try {
      const targets = await (await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json();
      url = targets.find((target) => target.type === 'page')?.webSocketDebuggerUrl ?? null;
    } catch {
      // Chrome is still starting.
    }
    if (!url) await sleep(250);
  }
  if (!url) throw new Error('Chrome did not open its debugging port');

  const socket = new WebSocket(url);
  await new Promise((resolve) => socket.addEventListener('open', resolve, { once: true }));
  let nextId = 1;
  const pending = new Map();
  const problems = [];
  socket.addEventListener('message', (event) => {
    const message = JSON.parse(event.data);
    if (message.id && pending.has(message.id)) {
      pending.get(message.id)(message);
      pending.delete(message.id);
    } else if (message.method === 'Runtime.exceptionThrown') {
      const text = message.params.exceptionDetails.exception?.description ?? message.params.exceptionDetails.text;
      problems.push(text);
      console.log('PAGE EXCEPTION', text);
    } else if (message.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(message.params.type)) {
      const text = message.params.args.map((arg) => arg.value ?? arg.description).join(' ');
      problems.push(text);
      console.log('PAGE', message.params.type, text);
    }
  });
  const send = (method, params = {}) => new Promise((resolve) => {
    const id = nextId++;
    pending.set(id, resolve);
    socket.send(JSON.stringify({ id, method, params }));
  });
  await send('Runtime.enable');
  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });

  const page = {
    send,
    problems,
    base: `http://127.0.0.1:${port}/index.html`,
    /** Evaluate an expression in the page and return its value. */
    async evaluate(expression) {
      const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
      if (result.result?.exceptionDetails) throw new Error(result.result.exceptionDetails.exception?.description ?? 'evaluate failed');
      return result.result?.result?.value;
    },
    /** Wait until an expression is truthy, polling every 250 ms. */
    async waitFor(expression, timeoutMs = 60000) {
      const until = Date.now() + timeoutMs;
      while (Date.now() < until) {
        if (await page.evaluate(expression)) return true;
        await sleep(250);
      }
      return false;
    },
    async key(code, type) {
      const key = code.startsWith('Key') ? code.slice(3).toLowerCase() : code;
      await send('Input.dispatchKeyEvent', { type, code, key, windowsVirtualKeyCode: key.length === 1 ? key.toUpperCase().charCodeAt(0) : 0 });
    },
    /** Hold a key down for a while, then let go. */
    async hold(code, ms) {
      await page.key(code, 'keyDown');
      await sleep(ms);
      await page.key(code, 'keyUp');
    },
    async tap(code) {
      await page.hold(code, 60);
    },
    async screenshot(quality = 85) {
      const capture = await send('Page.captureScreenshot', { format: 'jpeg', quality });
      return Buffer.from(capture.result.data, 'base64');
    },
    close() {
      socket.close();
      chrome.kill();
      server.kill();
    },
  };
  return page;
}
