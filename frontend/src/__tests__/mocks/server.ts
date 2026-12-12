import { setupServer } from 'msw/node';

/** Started in setup.ts. Add handlers inside a test with `server.use(...)`. */
export const server = setupServer();
