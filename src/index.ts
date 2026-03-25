#!/usr/bin/env node
/**
 * Boxie AI CSR - Express REST API (Without MCP)
 * 
 * Entry point for the Express server
 * Usage: npm start
 */

import { config } from './config.js';
import { zohoTokenManager } from './services/zohoTokenManager.js';

// Initialise the token manager BEFORE importing anything that creates Zoho clients
zohoTokenManager.init({
  clientId: config.zohoClientId,
  clientSecret: config.zohoClientSecret,
  refreshToken: config.zohoRefreshToken,
  accessToken: config.zohoAccessToken,
  accountsUrl: config.zohoAccountsUrl,
});

// Now safe to import the app (which imports Zoho clients)
const { createApp, logger } = await import('./app.js');

const app = createApp();

// Start server
const port = config.port || 3000;

app.listen(port, () => {
  logger.info('🚀 Boxie AI CSR API running on port ' + port);
  logger.info('📍 Health check: http://localhost:' + port + '/health');
  logger.info('📚 API overview: http://localhost:' + port + '/api');
  logger.info('📄 OpenAPI spec: http://localhost:' + port + '/openapi.json');
  logger.info('🧭 Swagger UI: http://localhost:' + port + '/swagger');
  logger.info('🔐 Authentication: ' + config.authMode + ' mode (' + (config.authMode === 'query' ? '?' + config.authQueryParam + '=key' : config.authHeaderName + ' header') + ')');
  logger.info('📊 Environment: ' + config.nodeEnv);
});

// Graceful shutdown
process.on('SIGTERM', () => {
  logger.info('SIGTERM received, shutting down gracefully...');
  process.exit(0);
});

process.on('SIGINT', () => {
  logger.info('SIGINT received, shutting down gracefully...');
  process.exit(0);
});
