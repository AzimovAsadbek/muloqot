import { buildApp } from './app.ts';
import { configuration } from './config.ts';

process.umask(0o077);
const { app } = await buildApp(configuration(), true);
for (const signal of ['SIGINT', 'SIGTERM'] as const)
  process.once(signal, () => {
    void app.close();
  });
await app.listen({ host: process.env.HOST || '127.0.0.1', port: Number(process.env.PORT || 3000) });
