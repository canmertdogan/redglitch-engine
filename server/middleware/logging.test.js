const test = require('node:test');
const assert = require('node:assert/strict');
const { stateMutationGuard, securityHeaders, isAllowedLoopbackOrigin, hasLoopbackHost, hostnameFromHostHeader, sendInternalError } = require('./logging');

function runGuard(origin) {
  const req = { method: 'POST', headers: origin === undefined ? {} : { origin } };
  let status = 200;
  let body = null;
  let nextCalled = false;
  const res = {
    status(code) { status = code; return this; },
    json(payload) { body = payload; return this; },
  };
  stateMutationGuard(req, res, () => { nextCalled = true; });
  return { status, body, nextCalled };
}

test('GET requests pass through untouched', () => {
  const req = { method: 'GET', headers: { origin: 'http://evil.example.com' } };
  let nextCalled = false;
  stateMutationGuard(req, {}, () => { nextCalled = true; });
  assert.ok(nextCalled);
});

test('allows loopback origins on any port', () => {
  for (const origin of ['http://localhost:3000', 'http://localhost:5173', 'http://127.0.0.1:3199', 'https://[::1]:8443', 'http://127.0.0.1:3001/path']) {
    const { nextCalled } = runGuard(origin);
    assert.ok(nextCalled, `expected loopback origin to pass: ${origin}`);
  }
});

test('allows missing origin (Electron debug) but rejects null origin (file:// untrusted)', () => {
  assert.ok(runGuard(undefined).nextCalled);
  assert.equal(runGuard('null').nextCalled, false);
  assert.equal(runGuard('null').status, 403);
});

test('rejects foreign origins with 403', () => {
  for (const origin of ['http://evil.example.com', 'http://localhost.evil.com', 'https://127.0.0.1.evil.com:3000', 'file:///etc/passwd']) {
    const { status, nextCalled } = runGuard(origin);
    assert.equal(nextCalled, false, `expected rejection: ${origin}`);
    assert.equal(status, 403);
  }
});

test('isAllowedLoopbackOrigin rejects opaque null and foreign origins, allows missing/loopback', () => {
  assert.equal(isAllowedLoopbackOrigin({}), true);
  assert.equal(isAllowedLoopbackOrigin({ origin: 'http://localhost:3000' }), true);
  assert.equal(isAllowedLoopbackOrigin({ origin: 'https://[::1]:8443' }), true);
  assert.equal(isAllowedLoopbackOrigin({ origin: 'null' }), false);
  assert.equal(isAllowedLoopbackOrigin({ origin: 'http://evil.example.com' }), false);
  assert.equal(isAllowedLoopbackOrigin({ referer: 'http://127.0.0.1:5173/editor.html' }), true);
  assert.equal(isAllowedLoopbackOrigin({ referer: 'https://evil.example.com/x' }), false);
});

test('hasLoopbackHost accepts missing/loopback hosts and rejects rebinding names', () => {
  assert.equal(hasLoopbackHost({}), true);
  assert.equal(hasLoopbackHost({ host: 'localhost:3000' }), true);
  assert.equal(hasLoopbackHost({ host: '127.0.0.1:3000' }), true);
  assert.equal(hasLoopbackHost({ host: '[::1]:3000' }), true);
  assert.equal(hasLoopbackHost({ host: 'evil.example.com:3000' }), false);
  assert.equal(hasLoopbackHost({ host: 'localhost.evil.com:3000' }), false);
  assert.equal(hostnameFromHostHeader('[::1]:3000'), '[::1]');
  assert.equal(hostnameFromHostHeader('LOCALHOST:3000'), 'localhost');
});

test('sendInternalError hides exception text and returns a correlationId', () => {
  let status = 0;
  let body = null;
  const res = {
    status(code) { status = code; return this; },
    json(payload) { body = payload; return this; },
  };
  const originalError = console.error;
  console.error = () => {};
  try {
    sendInternalError(res, 'unit-test', new Error('secret /Users/alice/project/server.js ENOENT stack'));
  } finally {
    console.error = originalError;
  }
  assert.equal(status, 500);
  assert.equal(body.error, 'Internal Server Error');
  assert.match(body.correlationId, /^[a-z0-9]+-[a-z0-9]+$/);
  assert.doesNotMatch(JSON.stringify(body), /secret|ENOENT|server\.js/);
});

test('securityHeaders allows blob/HTTPS/local connect-src and blob worker-src in CSP', () => {
  const headers = {};
  let nextCalled = false;
  securityHeaders({}, {
    setHeader(name, value) { headers[name] = value; },
  }, () => { nextCalled = true; });

  assert.ok(nextCalled);
  const csp = headers['Content-Security-Policy'] || '';
  assert.match(csp, /connect-src[^;]*'self'/);
  assert.match(csp, /connect-src[^;]*blob:/);
  assert.match(csp, /connect-src[^;]*https:/);
  assert.match(csp, /connect-src[^;]*http:\/\/127\.0\.0\.1:\*/);
  assert.match(csp, /connect-src[^;]*http:\/\/localhost:\*/);
  assert.match(csp, /worker-src[^;]*'self'[^;]*blob:/);
});

test('securityHeaders serves strict script CSP only for migrated pages', () => {
  const cspFor = (path) => {
    const headers = {};
    securityHeaders({ path }, {
      setHeader(name, value) { headers[name] = value; },
    }, () => {});
    return headers['Content-Security-Policy'] || '';
  };
  // Migrated pilot page: no 'unsafe-inline' anywhere in script-src (meta
  // and header must agree; scripts/__tests__/csp-pilot.test.js guards it).
  const strict = cspFor('/campaign_runtime.html');
  assert.doesNotMatch(strict, /script-src[^;]*'unsafe-inline'/);
  assert.match(strict, /script-src[^;]*'self'/);
  assert.match(strict, /script-src[^;]*blob:/);
  // Wave-2 migrated pages are strict too.
  assert.doesNotMatch(cspFor('/campaign_editor.html'), /script-src[^;]*'unsafe-inline'/);
  assert.doesNotMatch(cspFor('/tools.html'), /script-src[^;]*'unsafe-inline'/);
  assert.doesNotMatch(cspFor('/iso_editor.html'), /script-src[^;]*'unsafe-inline'/);
  assert.doesNotMatch(cspFor('/algorithm_editor.html'), /script-src[^;]*'unsafe-inline'/);
  assert.doesNotMatch(cspFor('/menu_editor.html'), /script-src[^;]*'unsafe-inline'/);
  assert.doesNotMatch(cspFor('/editor.html'), /script-src[^;]*'unsafe-inline'/);
  assert.doesNotMatch(cspFor('/logic_editor.html'), /script-src[^;]*'unsafe-inline'/);
  assert.doesNotMatch(cspFor('/docs.html'), /script-src[^;]*'unsafe-inline'/);
  assert.doesNotMatch(cspFor('/dashboard.html'), /script-src[^;]*'unsafe-inline'/);
  assert.doesNotMatch(cspFor('/editor3d.html'), /script-src[^;]*'unsafe-inline'/);
  assert.doesNotMatch(cspFor('/asset_manager.html'), /script-src[^;]*'unsafe-inline'/);
  // Everything else keeps the permissive default until extracted.
  assert.match(cspFor('/unmigrated-nonexistent.html'), /script-src[^;]*'unsafe-inline'/);
  assert.match(cspFor('/'), /script-src[^;]*'unsafe-inline'/);
});
