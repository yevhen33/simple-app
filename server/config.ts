import path from 'node:path';

const rootDir = path.resolve(import.meta.dirname, '..');

export const config = {
  port: Number(process.env.PORT ?? 5000),
  mongoUri: process.env.MONGODB_URI ?? 'mongodb://localhost:27017/myapp',
  uploadsDir: path.join(rootDir, 'uploads'),
  clientDir: path.join(rootDir, 'dist'),
  isProduction: process.env.NODE_ENV === 'production'
};
