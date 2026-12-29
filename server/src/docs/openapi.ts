// OpenAPI 3.0 specification, served as interactive docs at GET /api/docs.
const openapiSpec = {
  openapi: '3.0.3',
  info: {
    title: 'Easy Quick Form API',
    version: '1.0.0',
    description:
      'REST API for building dynamic forms and tracking their responses. Sign-in is Google-only (POST /auth/google); the old email/password endpoints return 410 Gone.',
    license: { name: 'MIT', url: 'https://opensource.org/licenses/MIT' },
  },
  servers: [{ url: '/api/v1', description: 'API v1' }],
  tags: [
    { name: 'Auth' },
    { name: 'User' },
    { name: 'Forms' },
    { name: 'Form Responses' },
    { name: 'Form Notifications' },
  ],
  components: {
    securitySchemes: {
      bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
    },
    schemas: {
      Error: {
        type: 'object',
        properties: {
          status: { type: 'string', example: 'fail' },
          message: { type: 'string' },
          errors: { type: 'object', additionalProperties: true },
        },
      },
      AuthResponse: {
        type: 'object',
        properties: {
          status: { type: 'string', example: 'success' },
          accessToken: { type: 'string' },
          data: {
            type: 'object',
            properties: {
              user: { $ref: '#/components/schemas/User' },
            },
          },
        },
      },
      NotificationSettings: {
        type: 'object',
        properties: {
          emailOnResponse: { type: 'boolean' },
          emailAvailable: {
            type: 'boolean',
            description: 'False when the server has no SMTP settings',
          },
          email: {
            type: 'string',
            format: 'email',
            nullable: true,
            description: 'Address the emails go to (the owner account)',
          },
          webhookUrl: { type: 'string', format: 'uri', nullable: true },
          webhookSecret: {
            type: 'string',
            nullable: true,
            description:
              'Key for the HMAC-SHA256 signature sent in X-EQF-Signature',
          },
        },
      },
      NotificationSettingsResponse: {
        type: 'object',
        properties: {
          status: { type: 'string', example: 'success' },
          data: {
            type: 'object',
            properties: {
              notifications: {
                $ref: '#/components/schemas/NotificationSettings',
              },
            },
          },
        },
      },
      WebhookPayload: {
        type: 'object',
        description:
          'Body the server POSTs to a form\'s webhook URL. The header X-EQF-Signature is "sha256=" followed by the hex HMAC-SHA256 of the raw body with the form\'s webhook secret.',
        properties: {
          event: { type: 'string', enum: ['response.created', 'webhook.test'] },
          formId: { type: 'string' },
          formName: { type: 'string' },
          responseId: { type: 'string', nullable: true },
          submittedAt: { type: 'string', format: 'date-time' },
          answers: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                question: { type: 'string', description: 'Plain text' },
                type: { type: 'string', nullable: true },
                answer: { description: 'Stored value, any JSON type' },
              },
            },
          },
        },
      },
      User: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          name: { type: 'string' },
          email: { type: 'string', format: 'email' },
          avatar: { type: 'string', nullable: true },
        },
      },
    },
  },
  paths: {
    '/auth/google': {
      post: {
        tags: ['Auth'],
        summary: 'Log in / sign up with a Google authorization code',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['code'],
                properties: { code: { type: 'string' } },
              },
            },
          },
        },
        responses: {
          200: {
            description: 'OK',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/AuthResponse' },
              },
            },
          },
        },
      },
    },
    '/auth/refresh': {
      get: {
        tags: ['Auth'],
        summary: 'Rotate the refresh-token cookie and get a new access token',
        responses: {
          200: { description: 'OK' },
          401: { description: 'No refresh token' },
          403: { description: 'Invalid / reused refresh token' },
        },
      },
    },
    '/auth/logout': {
      get: {
        tags: ['Auth'],
        summary: 'Log out (clears the refresh-token cookie)',
        responses: { 204: { description: 'No Content' } },
      },
    },
    '/user/profile': {
      get: {
        tags: ['User'],
        summary: 'Get the current user profile',
        security: [{ bearerAuth: [] }],
        responses: {
          200: { description: 'OK' },
          401: { description: 'Unauthorized' },
        },
      },
      patch: {
        tags: ['User'],
        summary: 'Update profile (name, email, avatar)',
        security: [{ bearerAuth: [] }],
        requestBody: {
          content: {
            'multipart/form-data': {
              schema: {
                type: 'object',
                properties: {
                  name: { type: 'string' },
                  email: { type: 'string', format: 'email' },
                  avatar: { type: 'string', format: 'binary' },
                },
              },
            },
          },
        },
        responses: {
          200: { description: 'OK' },
          401: { description: 'Unauthorized' },
        },
      },
    },
    '/user/delete-account': {
      delete: {
        tags: ['User'],
        summary: 'Soft-delete the current account',
        security: [{ bearerAuth: [] }],
        responses: { 204: { description: 'No Content' } },
      },
    },
    '/forms': {
      get: {
        tags: ['Forms'],
        summary: 'List forms (paginated, sortable, searchable)',
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'page', in: 'query', schema: { type: 'integer' } },
          { name: 'pageSize', in: 'query', schema: { type: 'integer' } },
          { name: 'sort', in: 'query', schema: { type: 'string' } },
          { name: 'search', in: 'query', schema: { type: 'string' } },
        ],
        responses: { 200: { description: 'OK' } },
      },
      post: {
        tags: ['Forms'],
        summary: 'Create a form',
        security: [{ bearerAuth: [] }],
        responses: { 201: { description: 'Created' } },
      },
    },
    '/forms/bulk-delete': {
      patch: {
        tags: ['Forms'],
        summary: 'Delete multiple forms',
        security: [{ bearerAuth: [] }],
        responses: { 200: { description: 'OK' } },
      },
    },
    '/forms/{id}': {
      get: {
        tags: ['Forms'],
        summary: 'Get a form by id',
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            schema: { type: 'string' },
          },
        ],
        responses: {
          200: { description: 'OK' },
          404: { description: 'Not found' },
        },
      },
      patch: {
        tags: ['Forms'],
        summary: 'Update a form',
        security: [{ bearerAuth: [] }],
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            schema: { type: 'string' },
          },
        ],
        responses: { 200: { description: 'OK' } },
      },
      delete: {
        tags: ['Forms'],
        summary: 'Delete a form',
        security: [{ bearerAuth: [] }],
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            schema: { type: 'string' },
          },
        ],
        responses: { 204: { description: 'No Content' } },
      },
    },
    '/forms/{id}/responses': {
      get: {
        tags: ['Form Responses'],
        summary: 'List responses for a form',
        security: [{ bearerAuth: [] }],
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            schema: { type: 'string' },
          },
        ],
        responses: { 200: { description: 'OK' } },
      },
      post: {
        tags: ['Form Responses'],
        summary: 'Submit a response to a form',
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            schema: { type: 'string' },
          },
        ],
        responses: { 201: { description: 'Created' } },
      },
    },
    '/forms/{id}/notifications': {
      get: {
        tags: ['Form Notifications'],
        summary: 'Get the notification settings of a form (owner only)',
        security: [{ bearerAuth: [] }],
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            schema: { type: 'string' },
          },
        ],
        responses: {
          200: {
            description: 'OK',
            content: {
              'application/json': {
                schema: {
                  $ref: '#/components/schemas/NotificationSettingsResponse',
                },
              },
            },
          },
          404: { description: 'Not found, or not your form' },
        },
      },
      patch: {
        tags: ['Form Notifications'],
        summary: 'Change the notification settings of a form (owner only)',
        description:
          'webhookUrl must be http(s) and resolve to a public address; an empty string or null removes the webhook. A signing secret is created with the first URL. emailOnResponse can only be turned on when the server has SMTP settings.',
        security: [{ bearerAuth: [] }],
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            schema: { type: 'string' },
          },
        ],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  emailOnResponse: { type: 'boolean' },
                  webhookUrl: { type: 'string', nullable: true },
                },
              },
            },
          },
        },
        responses: {
          200: {
            description: 'OK',
            content: {
              'application/json': {
                schema: {
                  $ref: '#/components/schemas/NotificationSettingsResponse',
                },
              },
            },
          },
          400: { description: 'Validation failed (see errors)' },
          404: { description: 'Not found, or not your form' },
        },
      },
    },
    '/forms/{id}/notifications/webhook-secret': {
      post: {
        tags: ['Form Notifications'],
        summary: 'Replace the webhook signing secret (owner only)',
        security: [{ bearerAuth: [] }],
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            schema: { type: 'string' },
          },
        ],
        responses: {
          200: {
            description: 'OK',
            content: {
              'application/json': {
                schema: {
                  $ref: '#/components/schemas/NotificationSettingsResponse',
                },
              },
            },
          },
          400: { description: 'The form has no webhook URL' },
          404: { description: 'Not found, or not your form' },
        },
      },
    },
    '/forms/{id}/notifications/webhook-test': {
      post: {
        tags: ['Form Notifications'],
        summary: 'Send a test request to the saved webhook URL (owner only)',
        description:
          'Sends one signed request with event "webhook.test" (5 s timeout, no retry, redirects not followed) and reports the outcome.',
        security: [{ bearerAuth: [] }],
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            schema: { type: 'string' },
          },
        ],
        responses: {
          200: {
            description: 'The test was attempted; see result',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    status: { type: 'string', example: 'success' },
                    data: {
                      type: 'object',
                      properties: {
                        result: {
                          type: 'object',
                          properties: {
                            ok: { type: 'boolean' },
                            status: {
                              type: 'integer',
                              nullable: true,
                              description: 'HTTP status of the endpoint',
                            },
                            error: { type: 'string', nullable: true },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
          400: { description: 'The form has no webhook URL' },
          404: { description: 'Not found, or not your form' },
        },
      },
    },
  },
} as const;

export default openapiSpec;
