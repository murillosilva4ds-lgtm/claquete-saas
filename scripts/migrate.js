const fs = require('node:fs');
const path = require('node:path');
const { Pool } = require('pg');

async function main() {
  const localEnv = path.join(__dirname, '..', '.env');
  if (!process.env.DATABASE_URL && fs.existsSync(localEnv)) process.loadEnvFile(localEnv);
  if (!process.env.DATABASE_URL) {
    throw new Error('Configure DATABASE_URL com a URL pooled do PostgreSQL antes de migrar.');
  }

  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    max: 1,
    connectionTimeoutMillis: 10000,
    allowExitOnIdle: true
  });
  try {
    const schema = fs.readFileSync(path.join(__dirname, '..', 'database', 'schema.sql'), 'utf8');
    await pool.query(schema);
    console.log('Schema Claquete aplicado com sucesso.');
  } finally {
    await pool.end();
  }
}

main().catch(error => {
  console.error('Falha ao aplicar migrations:', error.message);
  process.exitCode = 1;
});
