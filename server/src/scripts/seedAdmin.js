import { env } from '../config/env.js';
import { connectDatabase, disconnectDatabase } from '../config/db.js';
import { logger } from '../config/logger.js';
import { ROLES } from '../constants/roles.js';
import { User } from '../models/User.model.js';

async function seedAdmin() {
  if (!env.MONGODB_URI) {
    throw new Error('MONGODB_URI must be configured in server/.env');
  }
  if (!env.SEED_ADMIN_EMAIL || !env.SEED_ADMIN_PASSWORD) {
    throw new Error('SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD must be configured.');
  }
  if (env.NODE_ENV === 'production' && /ChangeMeStrong|replace_with/i.test(env.SEED_ADMIN_PASSWORD)) {
    throw new Error('Refusing to seed admin with a placeholder SEED_ADMIN_PASSWORD in production.');
  }

  await connectDatabase(env.MONGODB_URI);

  const email = env.SEED_ADMIN_EMAIL.trim().toLowerCase();
  const existing = await User.findOne({ email });

  if (existing) {
    logger.info({ email }, 'Admin account already exists; no changes made.');
  } else {
    const passwordHash = await User.hashPassword(env.SEED_ADMIN_PASSWORD);
    await User.create({
      name: env.SEED_ADMIN_NAME || 'System Admin',
      email,
      passwordHash,
      role: ROLES.ADMIN,
      isActive: true,
    });
    logger.info({ email }, 'Admin account created successfully.');
  }

  await disconnectDatabase();
}

seedAdmin().catch(async (err) => {
  logger.error({ err }, 'Admin seed failed');
  await disconnectDatabase();
  process.exit(1);
});
