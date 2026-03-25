import { createLogger, rootLogger } from '../../utils/logger.js';

export class Logger {
  private logger;

  constructor(module: string) {
    this.logger = createLogger({ module });
  }

  info(message: string, data?: any) {
    this.logger.info(message, data);
  }

  debug(message: string, data?: any) {
    this.logger.debug(message, data);
  }

  warn(message: string, data?: any) {
    this.logger.warn(message, data);
  }

  error(message: string, error?: any) {
    this.logger.error(message, error ? { error } : undefined);
  }
}

export const logger = rootLogger;
