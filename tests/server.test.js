const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const net = require('node:net');
const { after, before, test } = require('node:test');

const projectRoot = path.resolve(__dirname, '..');
const deviceKey = 'test-device-key-for-isolated-server';
let testRoot;
let serverProcess;
let baseUrl;
let serverOutput = '';

async function availablePort() {
  const probe = net.createServer();
  await new Promise((resolve, reject) => {
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', resolve);
  });
  const { port } = probe.address();
  await new Promise((resolve, reject) => probe.close(error => error ? reject(error) : resolve()));
  return port;
}

async function waitForServer() {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    if (serverProcess.exitCode !== null) {
      throw new Error(`Test server exited early:\n${serverOutput}`);
    }
    try {
      const response = await fetch(`${baseUrl}/api/dashboard`);
      if (response.ok) return;
    } catch {}
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  throw new Error(`Test server did not start:\n${serverOutput}`);
}

async function jsonRequest(pathname, method, body, headers = {}) {
  return fetch(`${baseUrl}${pathname}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body)
  });
}

before(async () => {
  testRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'frostiq-server-test-'));
  fs.mkdirSync(path.join(testRoot, 'data'));
  fs.copyFileSync(path.join(projectRoot, 'server.js'), path.join(testRoot, 'server.js'));
  fs.copyFileSync(path.join(projectRoot, 'app.js'), path.join(testRoot, 'app.js'));
  fs.copyFileSync(path.join(projectRoot, 'index.html'), path.join(testRoot, 'index.html'));
  fs.copyFileSync(path.join(projectRoot, 'styles.css'), path.join(testRoot, 'styles.css'));
  fs.copyFileSync(path.join(projectRoot, 'data', 'fridge.example.json'), path.join(testRoot, 'data', 'fridge.example.json'));

  const port = await availablePort();
  baseUrl = `http://127.0.0.1:${port}`;
  serverProcess = spawn(process.execPath, ['server.js'], {
    cwd: testRoot,
    env: {
      ...process.env,
      NODE_PATH: path.join(projectRoot, 'node_modules'),
      PORT: String(port),
      FROSTIQ_DEVICE_KEY: deviceKey
    },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  serverProcess.stdout.on('data', chunk => { serverOutput += chunk; });
  serverProcess.stderr.on('data', chunk => { serverOutput += chunk; });
  await waitForServer();
});

after(async () => {
  if (serverProcess && serverProcess.exitCode === null) {
    await new Promise(resolve => {
      serverProcess.once('exit', resolve);
      serverProcess.kill();
    });
  }
  if (testRoot) fs.rmSync(testRoot, { recursive: true, force: true });
});

test('serves the dashboard but never serves private project files', async () => {
  const page = await fetch(baseUrl);
  assert.equal(page.status, 200);
  assert.match(await page.text(), /Frostiq/);

  for (const pathname of ['/server.js', '/.env.example', '/data/fridge.example.json', '/package.json', '/%2e%2e/server.js']) {
    const response = await fetch(`${baseUrl}${pathname}`);
    assert.equal(response.status, 404, `${pathname} should not be publicly served`);
  }
});

test('rejects malformed or non-object JSON with a client error', async () => {
  const invalidJson = await fetch(`${baseUrl}/api/items`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{'
  });
  assert.equal(invalidJson.status, 400);

  const nonObject = await jsonRequest('/api/items', 'POST', null);
  assert.equal(nonObject.status, 400);

  const oversized = await jsonRequest('/api/items', 'POST', { name: 'x'.repeat(450001) });
  assert.equal(oversized.status, 413);
});

test('requires the configured key and records valid ESP32 telemetry', async () => {
  const payload = { temperature: 4.2, humidity: 46, doorOpen: false, deviceId: 'test-node' };
  const rejected = await jsonRequest('/api/iot/telemetry', 'POST', payload, { 'X-Frostiq-Key': 'wrong-key' });
  assert.equal(rejected.status, 401);

  const accepted = await jsonRequest('/api/iot/telemetry', 'POST', payload, { 'X-Frostiq-Key': deviceKey });
  assert.equal(accepted.status, 200);

  const dashboard = await (await fetch(`${baseUrl}/api/dashboard`)).json();
  assert.equal(dashboard.temperature, 4.2);
  assert.equal(dashboard.iot.deviceId, 'test-node');
});

test('validates inventory dates and prevents patching item identifiers', async () => {
  const invalid = await jsonRequest('/api/items', 'POST', {
    name: 'Test food',
    quantity: '1',
    category: 'Test',
    location: 'Shelf',
    expiryDate: '2026-02-31',
    value: 1
  });
  assert.equal(invalid.status, 400);

  const created = await jsonRequest('/api/items', 'POST', {
    name: 'Test food',
    quantity: '1',
    category: 'Test',
    location: 'Shelf',
    expiryDate: '2027-02-28',
    value: 1
  });
  assert.equal(created.status, 201);
  const item = await created.json();

  const patched = await jsonRequest(`/api/items/${item.id}`, 'PATCH', {
    id: 'changed-id',
    name: 'Updated test food'
  });
  assert.equal(patched.status, 200);
  const updated = await patched.json();
  assert.equal(updated.id, item.id);
  assert.equal(updated.name, 'Updated test food');
});
