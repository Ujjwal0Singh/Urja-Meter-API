require('express-async-errors');
const express = require('express');
const fs = require('fs');
const path = require('path');
const YAML = require('yaml');
const swaggerUi = require('swagger-ui-express');
const pinoHttp = require('pino-http');

const { LegacyClient } = require('./adapter/legacyClient');
const metersRouter = require('./routes/meters');
const hierarchyRouter = require('./routes/hierarchy');
const authRouter = require('./routes/auth');
const { errorHandler, notFoundHandler } = require('./middleware/errorHandler');

function createApp({ legacyClient } = {}) {
  const app = express();
  const client = legacyClient || new LegacyClient();

  app.use(pinoHttp({ level: process.env.LOG_LEVEL || 'info' }));
  app.use(express.json());

  app.get('/health', (req, res) => res.json({ status: 'ok' }));

  // --- OpenAPI / Swagger UI ---
  const openapiPath = path.join(__dirname, '..', 'docs', 'openapi.yaml');
  const openapiDoc = YAML.parse(fs.readFileSync(openapiPath, 'utf8'));
  app.get('/openapi.json', (req, res) => res.json(openapiDoc));
  app.use('/docs', swaggerUi.serve, swaggerUi.setup(openapiDoc));

  // --- API routes ---
  app.use('/api/v1/auth', authRouter(client));
  app.use('/api/v1/meters', metersRouter(client));
  app.use('/api/v1/hierarchy', hierarchyRouter(client));

  app.use(notFoundHandler);
  app.use(errorHandler);

  app.locals.legacyClient = client;
  return app;
}

module.exports = { createApp };
