import { config } from '../config.ts';
import { db } from '../db.ts';
import { getUserPushTokens } from '../pushTokens.ts';
import { createAdapters } from './index.ts';

// Single shared instance for features that send notifications or store files.
export const adapters = createAdapters({ ...config, pushTokenLookup: (userId) => getUserPushTokens(db, userId) });
