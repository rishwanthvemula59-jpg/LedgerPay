import { runMigrations } from './client.js';
import { seedDatabase } from './seedLib.js';

runMigrations()
  .then(() => seedDatabase({ forceReset: true }))
  .then(() => {
    console.log('Seed completed successfully.');
    process.exit(0);
  })
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  });
