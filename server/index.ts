import { createServer } from 'node:http';
import { createApp } from './app.ts';
import { config } from './config.ts';
import { connectDB } from './db.ts';
import { attachSocket } from './socket.ts';

try {
  await connectDB(config.mongoUri);
  console.info('Connected to MongoDB');
} catch (err) {
  console.error('Could not connect to MongoDB:', err);
  process.exit(1);
}

const app = createApp({
  uploadsDir: config.uploadsDir,
  clientDir: config.isProduction ? config.clientDir : undefined,
  sessionSecret: config.sessionSecret,
  secureCookie: config.secureCookie,
  trustProxy: config.trustProxy
});
const httpServer = createServer(app);
attachSocket(httpServer);

httpServer.listen(config.port, () => {
  console.info(`Server running on http://localhost:${config.port}`);
});
