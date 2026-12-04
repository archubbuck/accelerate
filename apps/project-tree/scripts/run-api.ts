import { createServer } from 'node:http';
import workbranchAdmin from '../api/workbranch-admin.ts';

createServer((request, response) => {
  if (new URL(request.url ?? '/', 'http://localhost').pathname === '/api/workbranch-admin') {
    void workbranchAdmin(request, response);
  } else {
    response.writeHead(404).end();
  }
}).listen(4301, '127.0.0.1', () => console.info('Workbranch API listening on http://127.0.0.1:4301'));
