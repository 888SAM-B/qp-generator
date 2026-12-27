import { waitUntil } from '@vercel/functions';
import { env } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import { executeGenerationJob } from './generationPipeline.service.js';

const pendingQueue = [];
const activeJobIds = new Set();
const queuedJobIds = new Set();
const idleResolvers = [];

function notifyIfIdle() {
  if (activeJobIds.size === 0 && pendingQueue.length === 0) {
    while (idleResolvers.length > 0) {
      const resolve = idleResolvers.shift();
      resolve();
    }
  }
}

function runGeneration(jobId) {
  const task = (async () => {
    try {
      await executeGenerationJob(jobId);
    } catch (err) {
      logger.error({ err, jobId }, 'Unhandled generation queue worker error');
    } finally {
      activeJobIds.delete(jobId);
      drainQueue();
      notifyIfIdle();
    }
  })();

  // Keep Vercel Serverless Function alive until background Gemini generation completes
  if (process.env.VERCEL) {
    waitUntil(task);
  }
}

function drainQueue() {
  const maxConcurrency = Math.max(1, Number(env.GENERATION_QUEUE_CONCURRENCY) || 2);

  while (activeJobIds.size < maxConcurrency && pendingQueue.length > 0) {
    const jobId = pendingQueue.shift();
    queuedJobIds.delete(jobId);
    activeJobIds.add(jobId);

    if (process.env.VERCEL) {
      runGeneration(jobId);
    } else {
      setImmediate(() => runGeneration(jobId));
    }
  }
}

export function enqueueGenerationJob(jobId) {
  const key = String(jobId);
  if (activeJobIds.has(key) || queuedJobIds.has(key)) {
    return { enqueued: false, reason: 'already_scheduled' };
  }
  queuedJobIds.add(key);
  pendingQueue.push(key);
  drainQueue();
  return { enqueued: true };
}

export function isGenerationJobScheduled(jobId) {
  const key = String(jobId);
  return activeJobIds.has(key) || queuedJobIds.has(key);
}

export function waitForGenerationQueueIdle() {
  if (activeJobIds.size === 0 && pendingQueue.length === 0) {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    idleResolvers.push(resolve);
  });
}
