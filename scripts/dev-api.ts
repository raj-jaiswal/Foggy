import { server } from './api-server.ts';

process.env.DATA_MODE ??= 'fixtures';
server.listen(3101, '127.0.0.1', () => console.log('Foggy API listening on http://127.0.0.1:3101'));
