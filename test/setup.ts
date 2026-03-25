import { beforeAll, vi } from 'vitest';

// Set up test environment
process.env.NODE_ENV = 'staging';
process.env.LOG_LEVEL = 'error';
process.env.ZOHO_DESK_BASE_URL = 'https://api.zoho.com';
process.env.ZOHO_DESK_KB_BASE_URL = 'https://kb.zoho.com';
process.env.ZOHO_DESK_ORG_ID = 'test-org-id';
process.env.ZOHO_DESK_ACCESS_TOKEN = 'test-token';
process.env.PORT = '3000';

beforeAll(() => {
  console.log = vi.fn();
  console.warn = vi.fn();
  console.info = vi.fn();
});
