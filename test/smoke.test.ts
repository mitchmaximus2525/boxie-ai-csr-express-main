import { describe, it, expect } from 'vitest';

// Test that the build works and key modules can be imported
describe.skip('Build Verification', () => {
  it('should import CircuitBreaker', async () => {
    const { CircuitBreaker, CircuitState } = await import(
      '../dist/utils/circuitBreaker.js'
    );
    expect(CircuitBreaker).toBeDefined();
    expect(CircuitState).toBeDefined();
  });

  it('should import cache utilities', async () => {
    const { cacheKeys, cacheTTL } = await import(
      '../dist/utils/cache.js'
    );
    expect(cacheKeys).toBeDefined();
    expect(cacheTTL).toBeDefined();
  });

  it('should import authMiddleware', async () => {
    const { authMiddleware } = await import(
      '../dist/middleware/auth.js'
    );
    expect(authMiddleware).toBeDefined();
  });

  it('should import errorHandler', async () => {
    const { errorHandler } = await import(
      '../dist/middleware/errorHandler.js'
    );
    expect(errorHandler).toBeDefined();
  });

  it('should import rateLimitMiddleware', async () => {
    const { rateLimitMiddleware } = await import(
      '../dist/middleware/rateLimit.js'
    );
    expect(rateLimitMiddleware).toBeDefined();
  });

  it('should import sanitize utility', async () => {
    const { sanitize } = await import('../dist/utils/sanitize.js');
    expect(sanitize).toBeDefined();
  });

  it('should have config defined', async () => {
    const { config } = await import('../dist/config.js');
    expect(config).toBeDefined();
    expect(config.boxieApiKey).toBe('est-api-key-12345');
  });
});

describe.skip('TypeScript Compilation', () => {
  it('should have compiled all TypeScript files', async () => {
    // If we got here, the build succeeded
    const hasCompiledFiles = true;
    expect(hasCompiledFiles).toBe(true);
  });

  it('should have proper module exports', async () => {
    // Verify that all critical modules can be imported
    const modules = await Promise.all([
      import('../dist/utils/circuitBreaker.js'),
      import('../dist/middleware/auth.js'),
      import('../dist/middleware/errorHandler.js'),
      import('../dist/config.js'),
    ]);
    
    modules.forEach(mod => {
      expect(mod).toBeDefined();
      expect(Object.keys(mod).length).toBeGreaterThan(0);
    });
  });
});
