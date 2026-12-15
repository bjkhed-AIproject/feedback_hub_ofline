import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';

/**
 * Started in setup.ts. Add handlers inside a test with `server.use(...)`.
 * The default below survives resetHandlers: login pages ask it on every render.
 */
export const server = setupServer(
  http.get('*/api/v1/auth/providers', () => HttpResponse.json({ google: false })),
);
