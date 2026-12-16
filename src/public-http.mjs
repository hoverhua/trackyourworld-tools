import express from 'express';
import { rateLimit } from 'express-rate-limit';
import { hostHeaderValidation } from '@modelcontextprotocol/sdk/server/middleware/hostHeaderValidation.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { createClient, DEFAULT_BASE_URL } from './client.mjs';
import { createPublicServer } from './mcp-server.mjs';

// This process sits behind a TLS reverse proxy on the same host. Each POST has
// its own MCP transport. Neither client headers nor local sessions are forwarded.
export function publicApp({ baseUrl = DEFAULT_BASE_URL, host = 'api.trackyourworld.cn', perMinute = 90 } = {}) {
  const { destinations, searchTrips, tripDetail } = createClient({ baseUrl, token: '', publicOnly: true });
  const guest = Object.freeze({ destinations, searchTrips, tripDetail });
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 'loopback');
  app.use(hostHeaderValidation(['127.0.0.1', 'localhost', '[::1]', host]));
  app.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  app.get('/health', (_req, res) => res.json({ status: 'ok' }));
  app.use('/mcp', rateLimit({ windowMs: 60000, limit: perMinute, standardHeaders: 'draft-8',
    legacyHeaders: false, message: { error: 'Too many requests' } }));
  app.all('/mcp', (req, res, next) => {
    const origin = req.get('origin');
    if (origin && !['https://' + host, 'https://chatgpt.com'].includes(origin)) return res.sendStatus(403);
    if (req.method !== 'POST') return res.set('Allow', 'POST').sendStatus(405);
    if (!req.is('application/json')) return res.sendStatus(415);
    next();
  });
  app.post('/mcp', express.json({ limit: '16kb', inflate: false }), async (req, res) => {
    if (Array.isArray(req.body)) return res.sendStatus(400);
    const server = createPublicServer(() => guest);
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    res.once('close', () => { server.close().catch(() => {}); });
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  });
  app.use((error, _req, res, _next) => {
    if (res.headersSent) return res.end();
    // Do not log rejected request bodies, upstream messages or authorization.
    const status = [400, 413, 415].includes(error.status) ? error.status : 500;
    res.status(status).json({ jsonrpc: '2.0', id: null, error: {
      code: status === 500 ? -32603 : -32600, message: status === 500 ? 'Internal error' : 'Invalid request',
    } });
  });
  return app;
}
