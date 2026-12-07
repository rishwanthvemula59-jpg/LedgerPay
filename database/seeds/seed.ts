// Authoritative seed entrypoint in database/seeds/seed.ts
// Delegates to @ledgerpay/api seed pipeline using PostgreSQL migrations and balanced journal entries.
export { seedDatabase, seedIfEmpty } from '../../apps/api/src/db/seedLib.js';
