import { createClient } from '@neon/neon-js/supabase';

const authUrl = import.meta.env.VITE_NEON_AUTH_URL;
const dataApiUrl = import.meta.env.VITE_NEON_DATA_API_URL;

const nativeFetch = globalThis.fetch.bind(globalThis);
const desktopCloud = window.location.protocol === 'file:' ? window.desktopApi : undefined;

// Better Auth's adapter calls the browser fetch directly. Keep that path for
// every other request, including offline photos and Cloudinary uploads.
if (desktopCloud && authUrl && dataApiUrl) {
  const endpoints = [new URL(authUrl), new URL(dataApiUrl)];
  globalThis.fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : input, window.location.href);
    if (!endpoints.some((endpoint) =>
      url.origin === endpoint.origin && url.pathname.startsWith(endpoint.pathname + '/'))) {
      return nativeFetch(input, init);
    }
    const request = new Request(input, init);
    request.signal.throwIfAborted();
    const body = request.body ? await request.text() : undefined;
    const response = await desktopCloud.fetchCloud({
      url: request.url,
      method: request.method,
      headers: Array.from(request.headers),
      body,
    });
    request.signal.throwIfAborted();
    return new Response([204, 205, 304].includes(response.status) ? null : response.body, response);
  };
}

export const backend = authUrl && dataApiUrl
  ? createClient({ auth: { url: authUrl }, dataApi: { url: dataApiUrl } })
  : null;

export const isBackendConfigured = Boolean(backend);

// Public share requests use the limited anonymous role, separate from account requests.
export const publicShareBackend = authUrl && dataApiUrl
  ? createClient({ auth: { url: authUrl, allowAnonymous: true }, dataApi: { url: dataApiUrl } })
  : null;

export const neonAuth = backend?.auth.getBetterAuthInstance() ?? null;

export type BackendSession = NonNullable<Awaited<ReturnType<NonNullable<typeof backend>['auth']['getSession']>>['data']['session']>;
