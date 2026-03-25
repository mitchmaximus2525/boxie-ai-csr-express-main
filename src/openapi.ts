import type { OpenAPIV3_1 } from 'openapi-types';
import { config } from './config.js';

function getSecurity(): Array<Record<string, string[]>> {
  return config.authMode === 'query'
    ? [{ QueryApiKey: [] }]
    : [{ HeaderApiKey: [] }];
}

export function buildOpenApiSpec() {
  const spec: OpenAPIV3_1.Document = {
      openapi: '3.1.0',
      info: {
        title: 'Boxie AI CSR - Express API',
        version: '1.0.0',
        description:
          'REST API for Zoho Desk ticket operations, KB search, internal docs, and AI-powered CSR workflows.',
      },
      servers: [{ url: '/' }],
      tags: [
        { name: 'System', description: 'Service health and metadata' },
        { name: 'Tickets', description: 'Zoho Desk ticket endpoints' },
        { name: 'AI', description: 'AI endpoints for ticket response and summarization' },
        { name: 'Contacts', description: 'Zoho contact endpoints' },
        { name: 'Knowledge Base', description: 'Zoho KB article endpoints' },
        { name: 'Internal Docs', description: 'Internal document search' },
      ],
      components: {
        securitySchemes: {
          HeaderApiKey: {
            type: 'apiKey',
            in: 'header',
            name: config.authHeaderName,
            description: `Use header ${config.authHeaderName}: <your-api-key>`,
          },
          QueryApiKey: {
            type: 'apiKey',
            in: 'query',
            name: config.authQueryParam,
            description: `Use query parameter ?${config.authQueryParam}=<your-api-key>`,
          },
        },
        schemas: {
          ApiEnvelope: {
            type: 'object',
            properties: {
              success: { type: 'boolean', example: true },
              data: { type: 'object', additionalProperties: true },
              count: { type: 'integer', example: 1 },
              requestId: { type: 'string', example: 'f5fd9012-3ac2-4f4f-b965-33cd6b3cdb4a' },
            },
          },
          ErrorResponse: {
            type: 'object',
            properties: {
              success: { type: 'boolean', example: false },
              error: {
                type: 'object',
                properties: {
                  code: { type: 'string', example: 'NOT_FOUND' },
                  message: { type: 'string', example: 'Resource not found' },
                },
              },
              requestId: { type: 'string', example: 'f5fd9012-3ac2-4f4f-b965-33cd6b3cdb4a' },
            },
          },
          GenerateResponseRequest: {
            type: 'object',
            properties: {
              tone: {
                type: 'string',
                enum: ['professional', 'friendly', 'urgent'],
                default: 'professional',
              },
              includeReferences: { type: 'boolean', default: true },
            },
          },
          SummarizeRequest: {
            type: 'object',
            properties: {
              includeNextSteps: { type: 'boolean', default: true },
              maxLength: { type: 'integer', default: 500 },
            },
          },
        },
      },
      security: getSecurity(),
      paths: {
        '/health': {
          get: {
            tags: ['System'],
            summary: 'Health check',
            security: [],
            responses: {
              '200': {
                description: 'Service healthy',
                content: {
                  'application/json': {
                    schema: { type: 'object', additionalProperties: true },
                  },
                },
              },
              '503': {
                description: 'Service degraded',
                content: {
                  'application/json': {
                    schema: { type: 'object', additionalProperties: true },
                  },
                },
              },
            },
          },
        },
        '/api': {
          get: {
            tags: ['System'],
            summary: 'API overview endpoint',
            security: [],
            responses: {
              '200': {
                description: 'API metadata and links',
                content: {
                  'application/json': {
                    schema: { type: 'object', additionalProperties: true },
                  },
                },
              },
            },
          },
        },
        '/openapi.json': {
          get: {
            tags: ['System'],
            summary: 'OpenAPI JSON document',
            security: [],
            responses: {
              '200': {
                description: 'OpenAPI spec',
                content: {
                  'application/json': {
                    schema: { type: 'object', additionalProperties: true },
                  },
                },
              },
            },
          },
        },
        '/api/tickets': {
          get: {
            tags: ['Tickets'],
            summary: 'Search tickets',
            parameters: [
              { in: 'query', name: 'search', schema: { type: 'string' } },
              { in: 'query', name: 'status', schema: { type: 'string' } },
              { in: 'query', name: 'priority', schema: { type: 'string' } },
              { in: 'query', name: 'assignee', schema: { type: 'string' } },
              { in: 'query', name: 'department', schema: { type: 'string' } },
              { in: 'query', name: 'limit', schema: { type: 'integer', default: 10 } },
              { in: 'query', name: 'offset', schema: { type: 'integer', default: 0 } },
            ],
            responses: {
              '200': {
                description: 'Tickets list',
                content: {
                  'application/json': {
                    schema: { $ref: '#/components/schemas/ApiEnvelope' },
                  },
                },
              },
              '400': {
                description: 'Validation failure',
                content: {
                  'application/json': {
                    schema: { $ref: '#/components/schemas/ErrorResponse' },
                  },
                },
              },
            },
          },
        },
        '/api/tickets/{id}': {
          get: {
            tags: ['Tickets'],
            summary: 'Get ticket details',
            parameters: [
              {
                in: 'path',
                name: 'id',
                required: true,
                schema: { type: 'string' },
                description: 'Zoho Desk ticket ID',
              },
            ],
            responses: {
              '200': {
                description: 'Ticket details',
                content: {
                  'application/json': {
                    schema: { $ref: '#/components/schemas/ApiEnvelope' },
                  },
                },
              },
              '404': {
                description: 'Ticket not found',
                content: {
                  'application/json': {
                    schema: { $ref: '#/components/schemas/ErrorResponse' },
                  },
                },
              },
            },
          },
        },
        '/api/tickets/{id}/threads': {
          get: {
            tags: ['Tickets'],
            summary: 'Get ticket threads',
            parameters: [
              {
                in: 'path',
                name: 'id',
                required: true,
                schema: { type: 'string' },
                description: 'Zoho Desk ticket ID',
              },
            ],
            responses: {
              '200': {
                description: 'Ticket threads',
                content: {
                  'application/json': {
                    schema: { $ref: '#/components/schemas/ApiEnvelope' },
                  },
                },
              },
            },
          },
        },
        '/api/ai/tickets/{id}/generate-response': {
          post: {
            tags: ['AI'],
            summary: 'Generate AI response draft',
            parameters: [
              {
                in: 'path',
                name: 'id',
                required: true,
                schema: { type: 'string' },
                description: 'Zoho Desk ticket ID',
              },
            ],
            requestBody: {
              required: false,
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/GenerateResponseRequest' },
                },
              },
            },
            responses: {
              '200': {
                description: 'Generated response draft',
                content: {
                  'application/json': {
                    schema: { $ref: '#/components/schemas/ApiEnvelope' },
                  },
                },
              },
              '503': {
                description: 'AI unavailable',
                content: {
                  'application/json': {
                    schema: { $ref: '#/components/schemas/ErrorResponse' },
                  },
                },
              },
            },
          },
        },
        '/api/ai/tickets/{id}/summarize': {
          post: {
            tags: ['AI'],
            summary: 'Summarize ticket with AI',
            parameters: [
              {
                in: 'path',
                name: 'id',
                required: true,
                schema: { type: 'string' },
                description: 'Zoho Desk ticket ID',
              },
            ],
            requestBody: {
              required: false,
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/SummarizeRequest' },
                },
              },
            },
            responses: {
              '200': {
                description: 'Ticket summary',
                content: {
                  'application/json': {
                    schema: { $ref: '#/components/schemas/ApiEnvelope' },
                  },
                },
              },
            },
          },
        },
        '/api/ai/tickets/{id}/similar-resolved': {
          get: {
            tags: ['AI'],
            summary: 'Suggest resolution based on similar cases',
            parameters: [
              {
                in: 'path',
                name: 'id',
                required: true,
                schema: { type: 'string' },
                description: 'Zoho Desk ticket ID',
              },
            ],
            responses: {
              '200': {
                description: 'Suggested resolution',
                content: {
                  'application/json': {
                    schema: { $ref: '#/components/schemas/ApiEnvelope' },
                  },
                },
              },
            },
          },
        },
        '/api/contacts/{id}': {
          get: {
            tags: ['Contacts'],
            summary: 'Get contact details',
            parameters: [
              {
                in: 'path',
                name: 'id',
                required: true,
                schema: { type: 'string' },
                description: 'Zoho contact ID',
              },
            ],
            responses: {
              '200': {
                description: 'Contact details',
                content: {
                  'application/json': {
                    schema: { $ref: '#/components/schemas/ApiEnvelope' },
                  },
                },
              },
            },
          },
        },
        '/api/kb/articles': {
          get: {
            tags: ['Knowledge Base'],
            summary: 'Search KB articles',
            parameters: [
              { in: 'query', name: 'search', schema: { type: 'string' } },
              { in: 'query', name: 'category', schema: { type: 'string' } },
              { in: 'query', name: 'status', schema: { type: 'string' } },
              { in: 'query', name: 'limit', schema: { type: 'integer', default: 10 } },
              { in: 'query', name: 'offset', schema: { type: 'integer', default: 0 } },
            ],
            responses: {
              '200': {
                description: 'KB article results',
                content: {
                  'application/json': {
                    schema: { $ref: '#/components/schemas/ApiEnvelope' },
                  },
                },
              },
            },
          },
        },
        '/api/kb/articles/{id}': {
          get: {
            tags: ['Knowledge Base'],
            summary: 'Get KB article by ID',
            parameters: [
              {
                in: 'path',
                name: 'id',
                required: true,
                schema: { type: 'string' },
                description: 'Knowledge base article ID',
              },
            ],
            responses: {
              '200': {
                description: 'KB article detail',
                content: {
                  'application/json': {
                    schema: { $ref: '#/components/schemas/ApiEnvelope' },
                  },
                },
              },
            },
          },
        },
        '/api/docs': {
          get: {
            tags: ['Internal Docs'],
            summary: 'Search internal docs',
            parameters: [
              { in: 'query', name: 'search', schema: { type: 'string' } },
              { in: 'query', name: 'category', schema: { type: 'string' } },
              { in: 'query', name: 'limit', schema: { type: 'integer', default: 10 } },
              { in: 'query', name: 'offset', schema: { type: 'integer', default: 0 } },
            ],
            responses: {
              '200': {
                description: 'Internal docs results',
                content: {
                  'application/json': {
                    schema: { $ref: '#/components/schemas/ApiEnvelope' },
                  },
                },
              },
            },
          },
        },
      },
    };

  return spec;
}
