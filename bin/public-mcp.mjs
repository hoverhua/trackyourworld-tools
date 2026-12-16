import { publicApp } from '../src/public-http.mjs';

const port = Number(process.env.PORT ?? 3031);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid PORT');
const app = publicApp({ baseUrl: process.env.TRACKYOURWORLD_PUBLIC_API_BASE_URL, host: process.env.TRACKYOURWORLD_PUBLIC_HOST });
const server = app.listen(port, '127.0.0.1', error => {
  if (error) throw error;
  console.log('TrackYourWorld public MCP listening on http://127.0.0.1:' + port + '/mcp');
});
for (const signal of ['SIGTERM', 'SIGINT']) process.once(signal, () => server.close());
