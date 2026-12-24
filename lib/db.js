const { Pool } = require('pg');

function getPool() {
  if (!process.env.DATABASE_URL) {
    const error = new Error('Configure DATABASE_URL com a URL pooled do PostgreSQL.');
    error.status = 503;
    throw error;
  }

  if (!globalThis.claquetePgPool) {
    globalThis.claquetePgPool = new Pool({
      connectionString: process.env.DATABASE_URL,
      max: 1,
      idleTimeoutMillis: 10000,
      connectionTimeoutMillis: 5000,
      allowExitOnIdle: true
    });
    globalThis.claquetePgPool.on('error', error => {
      console.error('Erro inesperado no pool PostgreSQL:', error.code || error.message);
    });
  }

  return globalThis.claquetePgPool;
}

async function transaction(callback) {
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    const result = await callback(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

module.exports = { getPool, transaction };
