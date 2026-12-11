import { buildApp } from './compose.js';

const port = Number(process.env.PORT) || 3000;
buildApp().listen(port, '127.0.0.1', () => console.log(`API server listening on 127.0.0.1:${port}`));
