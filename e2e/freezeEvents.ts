import type { Page } from '@playwright/test';

/**
 * Lets a test hold the picture still. The server polls live sources, such as the space station
 * every 10 seconds, and a marker that moves changes the globe. Call before `page.goto`; the
 * returned function drops every event update from then on and leaves the connection open.
 */
export async function prepareEventFreeze(page: Page): Promise<() => void> {
  let frozen = false;
  await page.routeWebSocket(
    (url) => url.pathname.startsWith('/socket.io/'),
    (client) => {
      const server = client.connectToServer();
      server.onMessage((message) => {
        if (frozen && message.toString().includes('"events:new"')) return;
        client.send(message);
      });
    }
  );
  return () => {
    frozen = true;
  };
}
