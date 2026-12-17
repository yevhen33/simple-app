import { createServer } from 'node:http';
import mongoose from 'mongoose';
import { createApp } from './app.ts';
import { config } from './config.ts';
import { connectDB } from './db.ts';
import { createSessionMiddleware } from './lib/auth.ts';
import { logger } from './lib/logger.ts';
import { createMailer } from './lib/mail.ts';
import { scheduleOrphanCleanup } from './lib/orphanUploads.ts';
import { scheduleUnconfirmedCleanup } from './lib/accounts.ts';
import { handleShutdownSignals } from './lib/shutdown.ts';
import { renameFields } from './migrations/renameFields.ts';
import { stripUploadsPrefix } from './migrations/stripUploadsPrefix.ts';
import { verifyExistingEmails } from './migrations/verifyExistingEmails.ts';
import { attachSocket, endSockets, pushToUser } from './socket.ts';

try {
  await connectDB(config.mongoUri);
  logger.info('Connected to MongoDB');
  // Field names first: the prefix migration works on the new ones
  await renameFields(logger);
  await stripUploadsPrefix(logger);
  await verifyExistingEmails(logger);
} catch (err) {
  logger.fatal({ err }, 'Could not connect to MongoDB or migrate its data');
  process.exit(1);
}

const sessionMiddleware = createSessionMiddleware({
  secret: config.sessionSecret,
  secureCookie: config.secureCookie
});
// Created first: the video signalling server attaches to it inside createApp
const httpServer = createServer();
const app = createApp({
  uploadsDir: config.uploadsDir,
  clientDir: config.isProduction ? config.clientDir : undefined,
  sessionMiddleware,
  // `io` is created below from this app's server; sign-outs only happen once it is listening
  onSessionEnded: ended => endSockets(io, ended),
  trustProxy: config.trustProxy,
  authRateLimit: { limit: config.authRateLimit, windowMs: 15 * 60 * 1000 },
  hsts: config.isProduction && config.secureCookie,
  httpServer,
  ice: config.ice,
  mailer: createMailer(config.mail),
  publicUrl: config.publicUrl,
  adminEmails: config.adminEmails,
  // `io` exists by the time anyone can like or comment
  pushNotification: (recipient, data) => pushToUser(io, recipient, data)
});
httpServer.on('request', app);
const io = attachSocket(httpServer, sessionMiddleware);

const stopOrphanCleanup = scheduleOrphanCleanup(config.uploadsDir);
const stopAccountCleanup = scheduleUnconfirmedCleanup(config.uploadsDir, ended =>
  endSockets(io, ended)
);

handleShutdownSignals({
  httpServer,
  closeSockets: () => io.close(),
  closeDatabase: () => mongoose.disconnect(),
  stopJobs: () => {
    stopOrphanCleanup();
    stopAccountCleanup();
  },
  log: logger
});

httpServer.listen(config.port, () => {
  logger.info(`Server running on http://localhost:${config.port}`);
});
