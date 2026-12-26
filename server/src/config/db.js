import mongoose from 'mongoose';
import { logger } from './logger.js';

mongoose.set('strictQuery', true);

let listenersAttached = false;
let connectPromise = null;

export async function connectDatabase(uri) {
  if (!uri) {
    throw new Error('MONGODB_URI is required to connect to MongoDB.');
  }

  // Reuse active connection across warm serverless invocations
  if (mongoose.connection.readyState === 1) {
    return mongoose.connection;
  }

  if (mongoose.connection.readyState === 2 && connectPromise) {
    await connectPromise;
    return mongoose.connection;
  }

  if (!listenersAttached) {
    listenersAttached = true;
    mongoose.connection.on('error', (err) => {
      logger.error({ err }, 'MongoDB connection error');
    });
    mongoose.connection.on('disconnected', () => {
      logger.warn('MongoDB disconnected');
      connectPromise = null;
    });
  }

  connectPromise = mongoose.connect(uri, {
    serverSelectionTimeoutMS: 10000,
    maxPoolSize: 20,
  });

  try {
    await connectPromise;
    logger.info({ dbName: mongoose.connection.name }, 'Connected to MongoDB');
    return mongoose.connection;
  } catch (err) {
    connectPromise = null;
    throw err;
  }
}

export async function disconnectDatabase() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
    logger.info('MongoDB connection closed');
  }
}

export function getDatabaseState() {
  const states = {
    0: 'disconnected',
    1: 'connected',
    2: 'connecting',
    3: 'disconnecting',
  };
  return states[mongoose.connection.readyState] || 'unknown';
}
