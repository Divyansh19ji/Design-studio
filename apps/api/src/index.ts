import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildServer } from './server.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });
dotenv.config();

const port = Number(process.env.PORT ?? 4000);
const host = process.env.HOST ?? '127.0.0.1';

const app = await buildServer({ logger: true });

try {
  await app.listen({ port, host });
  console.log(`AI Design Studio API listening at http://${host}:${port}`);
} catch (err) {
  app.log.error(err);
  process.exit(1);
}
