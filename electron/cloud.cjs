const { readFile } = require('node:fs/promises');
const path = require('node:path');

const AUTH_GET = new Set(['/get-session', '/token/anonymous']);
const AUTH_POST = new Set([
  '/sign-in/email', '/sign-up/email', '/sign-out', '/sign-in/email-otp',
  '/email-otp/send-verification-otp', '/email-otp/verify-email',
  '/request-password-reset', '/reset-password', '/change-password',
]);
const DATA_METHODS = new Set(['GET', 'HEAD', 'POST', 'PATCH', 'DELETE', 'PUT']);
const REQUEST_HEADERS = new Set([
  'accept', 'accept-profile', 'authorization', 'content-profile', 'content-type',
  'prefer', 'range', 'range-unit', 'x-client-info', 'x-neon-client-info',
]);
const RESPONSE_HEADERS = ['content-type', 'content-range', 'preference-applied', 'set-auth-jwt'];
const SESSION_COOKIE = '__Secure-neon-auth.session_token';

function withinEndpoint(url, endpoint) {
  return url.origin === endpoint.origin && url.pathname.startsWith(endpoint.pathname + '/');
}

async function storeSessionCookie(jar, url, headers) {
  for (const cookie of headers.getSetCookie()) {
    const [pair, ...attributes] = cookie.split(';');
    if (!pair.startsWith(SESSION_COOKIE + '=')) continue;
    const value = pair.slice(SESSION_COOKIE.length + 1);
    const maxAge = attributes.find((attribute) => /^\s*Max-Age=/i.test(attribute));
    const seconds = maxAge ? Number(maxAge.split('=')[1]) : undefined;
    if (!value || (seconds !== undefined && seconds <= 0)) {
      await jar.remove(url, SESSION_COOKIE);
    } else {
      await jar.set({
        url,
        name: SESSION_COOKIE,
        value,
        httpOnly: true,
        secure: true,
        sameSite: 'no_restriction',
        ...(Number.isFinite(seconds) ? { expirationDate: Date.now() / 1000 + seconds } : {}),
      });
    }
  }
}

async function fetchCloud(jar, rendererDirectory, request) {
  const config = JSON.parse(await readFile(path.join(rendererDirectory, 'desktop-cloud.json'), 'utf8'));
  const auth = new URL(config.authUrl);
  const data = new URL(config.dataUrl);
  const site = new URL(config.siteUrl);
  const target = new URL(request.url);
  const method = request.method.toUpperCase();
  const isAuth = withinEndpoint(target, auth);

  if (target.protocol !== 'https:' || target.username || target.password || site.protocol !== 'https:') {
    throw new Error('Invalid cloud endpoint');
  }
  if (isAuth) {
    const route = target.pathname.slice(auth.pathname.length);
    if (!(method === 'GET' && AUTH_GET.has(route)) && !(method === 'POST' && AUTH_POST.has(route))) {
      throw new Error('Invalid auth action');
    }
  } else if (!withinEndpoint(target, data) || !DATA_METHODS.has(method)) {
    throw new Error('Invalid data action');
  }

  const headers = new Headers(request.headers.filter(([name]) =>
    REQUEST_HEADERS.has(name.toLowerCase()) && (!isAuth || name.toLowerCase() !== 'authorization')));
  headers.set('Origin', site.origin);
  if (isAuth) {
    const [cookie] = await jar.get({ url: auth.href, name: SESSION_COOKIE });
    if (cookie) headers.set('Cookie', SESSION_COOKIE + '=' + cookie.value);
  }
  const upstream = await fetch(target, {
    method,
    headers,
    body: method === 'GET' || method === 'HEAD' ? undefined : request.body,
    redirect: 'error',
    signal: AbortSignal.timeout(30_000),
  });
  if (isAuth) await storeSessionCookie(jar, auth.href, upstream.headers);

  return {
    status: upstream.status,
    headers: Array.from(upstream.headers).filter(([name]) => RESPONSE_HEADERS.includes(name)),
    body: await upstream.text(),
  };
}

module.exports = { fetchCloud };
