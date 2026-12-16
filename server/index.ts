import { createServer } from 'node:http';
import { createApp } from './app.ts';
import { config } from './config.ts';
import { createSessionMiddleware } from './lib/auth.ts';
import { scheduleOrphanCleanup } from './lib/orphanUploads.ts';
import { connectDB } from './db.ts';
import { attachSocket, endSockets } from './socket.ts';

try {
  await connectDB(config.mongoUri);
  console.info('Connected to MongoDB');
} catch (err) {
  console.error('Could not connect to MongoDB:', err);
  process.exit(1);
}

const sessionMiddleware = createSessionMiddleware({
  secret: config.sessionSecret,
  secureCookie: config.secureCookie
});
const app = createApp({
  uploadsDir: config.uploadsDir,
  clientDir: config.isProduction ? config.clientDir : undefined,
  sessionMiddleware,
  // `io` is created below from this app's server; sign-outs only happen once it is listening
  onSessionEnded: ended => endSockets(io, ended),
  trustProxy: config.trustProxy,
  hsts: config.isProduction && config.secureCookie
});
const httpServer = createServer(app);
const io = attachSocket(httpServer, sessionMiddleware);

scheduleOrphanCleanup(config.uploadsDir);

httpServer.listen(config.port, () => {
  console.info(`Server running on http://localhost:${config.port}`);
});
