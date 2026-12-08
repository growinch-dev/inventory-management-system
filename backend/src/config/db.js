const db = require('../db');

/**
 * Connects to PostgreSQL (DATABASE_URL) and creates / updates the tables.
 *
 * Keeps the HTTP server alive even if the database is down: it retries every 5s
 * instead of exiting, and API calls recover automatically once it connects.
 */
const connectDB = async () => {
  const url = process.env.DATABASE_URL;
  const connectWithRetry = async () => {
    try {
      await db.connect(url);
      await db.syncAll();
      const where = (() => { try { const u = new URL(url); return `${u.hostname}:${u.port || 5432}${u.pathname}`; } catch { return 'database'; } })();
      console.log(`PostgreSQL connected: ${where}`);
    } catch (error) {
      console.error(`❌ PostgreSQL connection error: ${error.message}`);
      console.error('   Server is still running on its port, but the database is NOT connected.');
      console.error('   Check DATABASE_URL in backend/.env. Retrying in 5s...');
      await db.disconnect().catch(() => {});
      setTimeout(connectWithRetry, 5000);
    }
  };
  await connectWithRetry();
};

module.exports = connectDB;
