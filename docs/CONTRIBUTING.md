# Contributing to Boxie AI CSR

Thank you for your interest in contributing to Boxie! This document provides guidelines and instructions for developers.

## Getting Started

### Prerequisites

- **Node.js** 18.0.0 or higher
- **Yarn** 4.x (via Corepack)
- Git

### Setup Development Environment

```bash
# Clone the repository
git clone https://github.com/mitchmaximus2525/boxie-ai-csr-express.git
cd boxie-ai-csr-express

# Enable Corepack and activate the pinned Yarn version
corepack enable
corepack prepare yarn@4.13.0 --activate

# Install dependencies
yarn install

# Copy local JSON config template
cp local.settings.example.json local.settings.json

# Configure environment variables
# Edit local.settings.json with your Zoho Desk credentials and API keys
# See local.settings.example.json for required variables

# Start development server with hot reload
yarn dev
```

The development server runs on `http://localhost:3000` with TypeScript watch mode enabled.

## Development Workflow

### 1. Create a New Branch

Always create a feature branch from `main`:

```bash
git checkout main
git pull origin main
git checkout -b feature/your-feature-name
# or
git checkout -b fix/bug-description
# or
git checkout -b docs/documentation-update
```

**Branch naming conventions:**

- `feature/` - New features
- `fix/` - Bug fixes
- `docs/` - Documentation updates
- `refactor/` - Code refactoring
- `chore/` - Build, dependencies, tooling
- `test/` - Test additions or fixes

### 2. Make Your Changes

#### Code Style

The project uses:

- **TypeScript** (strict mode) - type safety first
- **ESM modules** - ES2022 syntax
- **Pino** - structured logging

**Code principles:**

- Keep functions focused and single-responsibility
- Use meaningful variable names
- Add JSDoc comments for public functions
- Handle errors explicitly
- Avoid `any` types

**Example:**

```typescript
/**
 * Retrieve ticket details with caching and resilience
 * @param ticketId - The Zoho ticket ID
 * @returns Promise resolving to ticket details
 * @throws AppError if ticket not found or API fails
 */
async getTicket(ticketId: string): Promise<Ticket> {
  // Implementation with error handling
}
```

#### Commit Hygiene

Write clear, descriptive commits using conventional commits:

```bash
git commit -m "feat: Add AI response generation endpoint

- Integrate Catalyst QuickML for response drafting
- Add tone parameter (professional/friendly/technical)
- Include source attribution and confidence score
- Add caching for frequently requested tickets"
```

**Commit format:** `<type>(<scope>): <subject>`

**Types:**

- `feat` - New feature
- `fix` - Bug fix
- `docs` - Documentation
- `style` - Formatting (not code changes)
- `refactor` - Code restructuring
- `test` - Test additions
- `chore` - Build/dependency updates
- `perf` - Performance improvements

### 3. Testing

All code additions require tests.

```bash
# Run tests once
yarn test

# Run tests in watch mode (for development)
yarn test:watch

# Generate coverage report
yarn test:coverage
```

**Testing guidelines:**

- Minimum 80% code coverage for new features
- Test happy path and error cases
- Use descriptive test names
- Group tests using `describe` blocks

**Example test:**

```typescript
describe('ZohoDeskClient', () => {
  describe('getTicket', () => {
    it('should return ticket from cache if available', async () => {
      const ticketId = 'TK-123';
      const cached = { id: ticketId, subject: 'Test' };
      
      cacheManager.set(cacheKeys.ticket(ticketId), cached);
      const result = await client.getTicket(ticketId);
      
      expect(result).toEqual(cached);
    });

    it('should throw AppError when ticket not found', async () => {
      mockClient.get.mockRejectedValue(new AxiosError('Not Found'));
      
      await expect(client.getTicket('INVALID')).rejects.toThrow(AppError);
    });
  });
});
```

### 4. Linting and Type Checking

```bash
# Check for linting errors
yarn lint

# Automatically fix linting issues
yarn lint:fix

# Type check without emitting code
yarn type-check
```

Before pushing, run:

```bash
yarn lint:fix && yarn type-check && yarn test
```

### 5. Build and Verify

```bash
# Build TypeScript
yarn build

# Run the built version
yarn start

# Verify server is healthy
curl -H "X-API-Key: test-key" http://localhost:3000/health
```

### 6. Create a Pull Request

```bash
# Push your branch
git push origin feature/your-feature-name
```

Then create a Pull Request on GitHub with:

**PR Title:** Follow commit convention (e.g., `feat: Add response generation endpoint`)

**PR Description:**

```markdown
## Description
Brief description of what this PR does.

## Changes
- Bullet 1
- Bullet 2
- Bullet 3

## Testing
How was this tested? Include steps to reproduce if applicable.

## Related Issues
Fixes #123
```

## Code Structure

### Directory Layout

```
src/
├── app.ts                 # Express app setup
├── index.ts               # Entry point
├── config.ts              # Configuration (Zod validation)
├── middleware/            # Express middleware
│   ├── auth.ts           # API key authentication
│   ├── errorHandler.ts   # Centralized error handling
│   ├── rateLimit.ts      # Rate limiting
│   └── requestId.ts      # Request ID tracking
├── routes/               # Route handlers
│   ├── tickets.ts
│   ├── contacts.ts
│   ├── kb.ts
│   ├── docs.ts
│   └── ai.ts
├── services/             # Business logic & Zoho integration
│   ├── zohoDeskClient.ts
│   ├── zohoKBClient.ts
│   └── internalDocs.ts
├── utils/                # Utility functions
│   ├── cache.ts          # TTL-based caching
│   ├── circuitBreaker.ts # Circuit breaker pattern
│   ├── http.ts           # HTTP client setup
│   ├── normalize.ts      # Data normalization
│   └── sanitize.ts       # Input sanitization
└── catalyst/             # AI/RAG integration
    ├── services/
    │   ├── smartSupportSearch.ts
    │   ├── quickmlRag.ts
    │   └── deskExtensionHandler.ts
    └── utils/
        └── logger.ts
```

### Adding a New Feature

**Example: Add new endpoint**

1. **Create route handler** in `src/routes/`

   ```typescript
   // src/routes/newFeature.ts
   export default router;
   ```

2. **Add service if needed** in `src/services/`

   ```typescript
   // src/services/newFeatureClient.ts
   export class NewFeatureClient { }
   ```

3. **Integrate in app** in `src/app.ts`

   ```typescript
   import newFeatureRouter from './routes/newFeature.js';
   app.use('/api/newfeature', authMiddleware, newFeatureRouter);
   ```

4. **Add tests** in `test/`

5. **Document in README** if user-facing

## Key Services

### ZohoDeskClient (`src/services/zohoDeskClient.ts`)

- Handles Zoho Desk API communication
- Includes caching and circuit breaker protection
- Methods: `getTicket()`, `searchTickets()`, `getContact()`, `getTicketThread()`

### ZohoKBClient (`src/services/zohoKBClient.ts`)

- Handles Zoho Knowledge Base API communication
- Methods: `getArticle()`, `searchArticles()`

### SmartSupportSearch (`src/catalyst/services/smartSupportSearch.ts`)

- Unified search across tickets, KB, and contacts
- Methods: `search()`, `findSimilarResolved()`

### CacheManager (`src/utils/cache.ts`)

- TTL-based in-memory caching
- Per-resource-type expiration times
- Singleton instance: `cacheManager`

### CircuitBreaker (`src/utils/circuitBreaker.ts`)

- Prevents cascading API failures
- 3-state machine: CLOSED → OPEN → HALF_OPEN
- Instances: `zohoDeskCircuitBreaker`, `zohoKBCircuitBreaker`

## Debugging

### Enable Verbose Logging

Set log level in `local.settings.json`:

```json
{
  "env_variables": {
    "LOG_LEVEL": "debug"
  }
}
```

### Use Chrome DevTools

```bash
# Start with Node debugger
yarn dev -- --inspect-brk
```

Then open `chrome://inspect` to debug.

### Common Issues

**Port 3000 already in use:**

```bash
# Kill existing Node process
Get-Process -Name node | Stop-Process -Force
```

**Dependencies not installed:**

```bash
# Clear cache and reinstall
rm -rf node_modules yarn.lock
yarn install
```

**TypeScript errors:**

```bash
# Make sure tsconfig is valid
yarn type-check

# Rebuild
yarn build
```

## Performance Considerations

- **Caching:** Use cache for frequently accessed data (tickets, contacts, KB articles)
- **Circuit breaker:** Protect external API calls to prevent cascading failures
- **Rate limiting:** Default 60 req/min to prevent abuse
- **Logging:** Use structured logging (JSON) for prod analysis

## Security Guidelines

- **Never commit secrets:** Use `local.settings.example.json` for local templates
- **Validate input:** Use Zod for request validation
- **Sanitize output:** Use sanitization utilities to prevent XSS
- **Authentication:** All endpoints except `/health` and `/api` require API key
- **HTTPS:** Enable in production via reverse proxy (nginx, load balancer)

## Documentation

- Update README if adding user-facing features
- Keep inline JSDoc comments for complex logic
- Document new configuration options in `local.settings.example.json`
- Add implementation guides for major features (see `CACHING_IMPLEMENTATION.md`, `CIRCUIT_BREAKER_GUIDE.md`)

## Performance Profiling

```bash
# Create flame graph
yarn dev -- --prof
node --prof-process isolate-*.log > profile.txt
```

## Compatibility

- **Node.js:** 18+ (ES2022 support required)
- **Browsers:** N/A (Node.js backend only)
- **Zoho APIs:** Uses v1 endpoints

## Getting Help

- **Questions:** Check existing issues and documentation
- **Bugs:** Create a GitHub issue with reproduction steps
- **Security:** Report to maintainers privately, do not create public issues

## License

By contributing, you agree your code will be licensed under the MIT License.

## Code of Conduct

- Be respectful and constructive
- Provide helpful feedback on PRs
- Test your code before submitting
- Don't commit directly to main

---

**Happy coding!** 🚀
