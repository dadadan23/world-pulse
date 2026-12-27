/**
 * Renderer-layer runtime configuration.
 * All environment variables consumed by the frontend are centralised here so
 * that changes to env var names or defaults only need to be made in one place.
 */

/**
 * Base URL of the World Pulse backend server. A production web build is served by that server, so
 * it uses the page's own address and works from any device. The dev server and the desktop app
 * (a `file://` page) have no such address and use the local one.
 */
export function resolveServerUrl(
  configured: string | undefined,
  isDev: boolean,
  page: Pick<Location, 'protocol' | 'origin'>
): string {
  if (configured) return configured;
  return !isDev && page.protocol.startsWith('http') ? page.origin : 'http://localhost:3000';
}

export const SERVER_URL: string = resolveServerUrl(
  import.meta.env.VITE_SERVER_URL,
  import.meta.env.DEV,
  window.location
);
