import http from 'node:http';
import { config } from './config.js';
import { handleRequest } from './app.js';
import { getStorageMode } from './store.js';

const server = http.createServer(handleRequest);

server.listen(config.port, () => {
  const displayUrl = config.baseUrl || `http://localhost:${config.port}`;
  const mode = getStorageMode();
  console.log(`\nDrive Links rodando em: ${displayUrl}`);
  console.log(`Painel administrativo:  ${displayUrl}/admin`);
  console.log(
    `Armazenamento JSON:     ${mode === 'vercel-blob' ? `Vercel Blob (${config.blobPath})` : config.jsonPath}\n`
  );
});

function shutdown() {
  server.close(() => {
    process.exit(0);
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
