import { createLogger } from './logger.js';

const logger = createLogger({ module: 'circuit-breaker' });

export enum CircuitState {
  CLOSED = 'CLOSED',      // Normal operation
  OPEN = 'OPEN',          // Failing, reject requests
  HALF_OPEN = 'HALF_OPEN', // Testing if recovered
}

export interface CircuitBreakerConfig {
  name: string; // Name of the service being protected
  failureThreshold?: number; // Failed requests before opening (default 5)
  successThreshold?: number; // Successes in HALF_OPEN before closing (default 2)
  timeout?: number; // Milliseconds before trying recovery (default 60000)
  windowSize?: number; // Rolling window for failure counting (default 60000)
}

export interface CircuitBreakerStats {
  state: CircuitState;
  failureCount: number;
  successCount: number;
  totalRequests: number;
  totalFailures: number;
  lastFailureTime?: number;
  openedAt?: number;
}

/**
 * Circuit Breaker
 * Prevents cascading failures by rejecting requests when upstream service is failing
 * 
 * States:
 * - CLOSED: Normal operation, requests pass through
 * - OPEN: Too many failures, reject new requests
 * - HALF_OPEN: Testing if service recovered, allow limited requests
 */
export class CircuitBreaker {
  private state: CircuitState = CircuitState.CLOSED;
  private failureCount: number = 0;
  private successCount: number = 0;
  private totalRequests: number = 0;
  private totalFailures: number = 0;
  private lastFailureTime: number | undefined;
  private openedAt: number | undefined;
  private failureTimestamps: number[] = [];

  private config: Required<CircuitBreakerConfig>;

  constructor(config: CircuitBreakerConfig) {
    this.config = {
      name: config.name,
      failureThreshold: config.failureThreshold || 5,
      successThreshold: config.successThreshold || 2,
      timeout: config.timeout || 60000, // 1 minute
      windowSize: config.windowSize || 60000, // 1 minute rolling window
    };

    logger.info({ service: this.config.name, config: this.config }, 'Circuit breaker initialized');
  }

  /**
   * Execute a function with circuit breaker protection
   */
  async execute<T>(fn: () => Promise<T>): Promise<T> {
    // Check if circuit should transition to HALF_OPEN
    if (this.state === CircuitState.OPEN) {
      if (this.isRecoveryTimeElapsed()) {
        this.transitionTo(CircuitState.HALF_OPEN);
      } else {
        logger.warn({ service: this.config.name }, 'Circuit breaker OPEN, rejecting request');
        throw new Error(
          `Circuit breaker for ${this.config.name} is OPEN. Service is unavailable. Retry after ${this.getRemainingTimeout()}ms`
        );
      }
    }

    this.totalRequests++;

    try {
      const result = await fn();

      // Success: record it
      this.recordSuccess();
      return result;
    } catch (error) {
      // Failure: record it and potentially open circuit
      this.recordFailure();
      throw error;
    }
  }

  /**
   * Record a successful request
   */
  private recordSuccess(): void {
    // Clean up old failure timestamps (rolling window)
    const now = Date.now();
    this.failureTimestamps = this.failureTimestamps.filter((ts) => now - ts < this.config.windowSize);

    if (this.state === CircuitState.HALF_OPEN) {
      this.successCount++;
      logger.info(
        { service: this.config.name, successCount: this.successCount },
        'Success in HALF_OPEN state'
      );

      if (this.successCount >= this.config.successThreshold) {
        this.transitionTo(CircuitState.CLOSED);
        this.reset();
      }
    }
  }

  /**
   * Record a failed request
   */
  private recordFailure(): void {
    this.failureCount++;
    this.totalFailures++;
    this.lastFailureTime = Date.now();
    this.failureTimestamps.push(this.lastFailureTime);

    logger.warn(
      {
        service: this.config.name,
        failureCount: this.failureCount,
        state: this.state,
      },
      'Request failed'
    );

    // Check if threshold exceeded
    if (this.failureCount >= this.config.failureThreshold) {
      if (this.state === CircuitState.CLOSED) {
        this.transitionTo(CircuitState.OPEN);
        this.openedAt = Date.now();
      } else if (this.state === CircuitState.HALF_OPEN) {
        // Failed in HALF_OPEN, go back to OPEN
        this.transitionTo(CircuitState.OPEN);
        this.openedAt = Date.now();
      }
    }
  }

  /**
   * Check if recovery timeout has elapsed
   */
  private isRecoveryTimeElapsed(): boolean {
    if (!this.openedAt) return false;
    return Date.now() - this.openedAt >= this.config.timeout;
  }

  /**
   * Get remaining timeout in milliseconds
   */
  private getRemainingTimeout(): number {
    if (!this.openedAt) return 0;
    const remaining = this.config.timeout - (Date.now() - this.openedAt);
    return Math.max(0, remaining);
  }

  /**
   * Transition to new state
   */
  private transitionTo(newState: CircuitState): void {
    if (this.state !== newState) {
      logger.info(
        { service: this.config.name, from: this.state, to: newState },
        'Circuit breaker state transition'
      );
      this.state = newState;
    }
  }

  /**
   * Reset counters when transitioning to CLOSED
   */
  private reset(): void {
    this.failureCount = 0;
    this.successCount = 0;
    this.failureTimestamps = [];
    logger.info({ service: this.config.name }, 'Circuit breaker reset (recovered)');
  }

  /**
   * Get current state
   */
  getState(): CircuitState {
    return this.state;
  }

  /**
   * Get statistics
   */
  getStats(): CircuitBreakerStats {
    return {
      state: this.state,
      failureCount: this.failureCount,
      successCount: this.successCount,
      totalRequests: this.totalRequests,
      totalFailures: this.totalFailures,
      lastFailureTime: this.lastFailureTime,
      openedAt: this.openedAt,
    };
  }

  /**
   * Manually reset the circuit breaker
   */
  manualReset(): void {
    logger.warn({ service: this.config.name }, 'Circuit breaker manually reset');
    this.transitionTo(CircuitState.CLOSED);
    this.reset();
  }

  /**
   * Check health endpoint (for monitoring)
   */
  isHealthy(): boolean {
    return this.state === CircuitState.CLOSED;
  }
}

/**
 * Create circuit breakers for each service
 */
const circuitBreakers = new Map<string, CircuitBreaker>();

export function getOrCreateCircuitBreaker(config: CircuitBreakerConfig): CircuitBreaker {
  if (!circuitBreakers.has(config.name)) {
    circuitBreakers.set(config.name, new CircuitBreaker(config));
  }
  return circuitBreakers.get(config.name)!;
}

export function getAllCircuitBreakerStats(): Record<string, CircuitBreakerStats> {
  const stats: Record<string, CircuitBreakerStats> = {};
  circuitBreakers.forEach((cb, name) => {
    stats[name] = cb.getStats();
  });
  return stats;
}

// Create singleton circuit breakers for Zoho services
export const zohoDeskCircuitBreaker = getOrCreateCircuitBreaker({
  name: 'zoho-desk',
  failureThreshold: 5,
  successThreshold: 2,
  timeout: 60000, // 1 minute
});

export const zohoKBCircuitBreaker = getOrCreateCircuitBreaker({
  name: 'zoho-kb',
  failureThreshold: 5,
  successThreshold: 2,
  timeout: 60000, // 1 minute
});
