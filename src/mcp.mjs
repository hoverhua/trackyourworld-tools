#!/usr/bin/env node
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createTrackYourWorldServer } from './mcp-server.mjs';

async function main() {
  const server = createTrackYourWorldServer();
  await server.connect(new StdioServerTransport());
}

main().catch(() => {
  process.stderr.write('无法启动星迹 MCP 服务。\n');
  process.exitCode = 1;
});
