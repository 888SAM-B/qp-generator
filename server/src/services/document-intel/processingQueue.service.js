import { waitUntil } from '@vercel/functions';
import { env } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import { processDocumentPipeline } from './processingPipeline.service.js';

const pendingQueue = [];
const activeDocumentIds = new Set();
const queuedDocumentIds = new Set();
const idleResolvers = [];

function notifyIfIdle() {
  if (activeDocumentIds.size === 0 && pendingQueue.length === 0) {
    while (idleResolvers.length > 0) {
      const resolve = idleResolvers.shift();
      resolve();
    }
  }
}

function runJob(job) {
  const task = (async () => {
    try {
      await processDocumentPipeline(job.documentId, job.options);
    } catch (err) {
      logger.error({ err, documentId: job.documentId }, 'Unhandled queue worker error');
    } finally {
      activeDocumentIds.delete(job.documentId);
      drainQueue();
      notifyIfIdle();
    }
  })();

  // Keep Vercel Serverless Function alive until background document extraction/OCR finishes
  if (process.env.VERCEL) {
    waitUntil(task);
  }
}

function drainQueue() {
  const maxConcurrency = Math.max(1, Number(env.DOC_QUEUE_CONCURRENCY) || 2);

  while (activeDocumentIds.size < maxConcurrency && pendingQueue.length > 0) {
    const job = pendingQueue.shift();
    queuedDocumentIds.delete(job.documentId);
    activeDocumentIds.add(job.documentId);

    if (process.env.VERCEL) {
      runJob(job);
    } else {
      setImmediate(() => runJob(job));
    }
  }
}

/**
 * Enqueues a document for asynchronous, idempotent background processing.
 * Returns { enqueued: false } if the same document is already queued or running.
 */
export function enqueueDocumentProcessing(documentId, options = {}) {
  const key = String(documentId);
  if (activeDocumentIds.has(key) || queuedDocumentIds.has(key)) {
    return { enqueued: false, reason: 'already_scheduled' };
  }

  queuedDocumentIds.add(key);
  pendingQueue.push({ documentId: key, options });
  drainQueue();
  return { enqueued: true };
}

export function isDocumentScheduled(documentId) {
  const key = String(documentId);
  return activeDocumentIds.has(key) || queuedDocumentIds.has(key);
}

export function getQueueStats() {
  return {
    active: activeDocumentIds.size,
    queued: pendingQueue.length,
  };
}

/**
 * Resolves when all currently queued and active document jobs complete.
 * Useful for graceful shutdown and deterministic integration tests.
 */
export function waitForQueueIdle() {
  if (activeDocumentIds.size === 0 && pendingQueue.length === 0) {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    idleResolvers.push(resolve);
  });
}
