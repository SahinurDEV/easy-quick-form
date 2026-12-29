// OpenAPI 3.0 specification, served as interactive docs at GET /api/docs.
const errorContent = {
  'application/json': { schema: { $ref: '#/components/schemas/Error' } },
};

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
    { name: 'File Uploads' },
    { name: 'Form Notifications' },
    { name: 'Form Limits & Protection' },
  ],
  components: {
    securitySchemes: {
      bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
    },
    schemas: {
      VisibilityRule: {
        type: 'object',
        description:
          'Conditional logic of a form element: the element is shown when all (or any) of the conditions hold, and is otherwise not shown, not required and not part of a response. A condition reads the answer to an element that comes earlier in the form. A condition whose source is itself hidden does not hold. A rule with a condition that does not fit the form (source deleted or not earlier, operator not offered for the type of the source, option deleted, value missing) is ignored as a whole: the element is always shown.',
        required: ['match', 'conditions'],
        properties: {
          match: { type: 'string', enum: ['all', 'any'] },
          conditions: {
            type: 'array',
            minItems: 1,
            maxItems: 10,
            items: {
              type: 'object',
              required: ['source', 'operator'],
              properties: {
                source: {
                  type: 'string',
                  description: 'Id of an earlier element of the form',
                },
                operator: {
                  type: 'string',
                  description:
                    'By type of the source. multi-choice, dropdown, combobox: is, is_not, is_any_of. checklist: includes. checkbox, switch: is_checked, is_not_checked. number: eq, neq, lt, lte, gt, gte. single-line, multi-line, rich-text: is_empty, is_not_empty, equals, contains (case is ignored). date: before, after.',
                  enum: [
                    'is',
                    'is_not',
                    'is_any_of',
                    'includes',
                    'is_checked',
                    'is_not_checked',
                    'eq',
                    'neq',
                    'lt',
                    'lte',
                    'gt',
                    'gte',
                    'is_empty',
                    'is_not_empty',
                    'equals',
                    'contains',
                    'before',
                    'after',
                  ],
                },
                value: {
                  description:
                    'What the answer is compared with: the id of an option (`options[].value`, never its label) for is, is_not and includes, a list of option ids for is_any_of, a number for the number operators, text for equals and contains, a day as YYYY-MM-DD for before and after. Absent for the other operators.',
                  oneOf: [
                    { type: 'string', maxLength: 200 },
                    { type: 'number' },
                    { type: 'array', items: { type: 'string' } },
                  ],
                },
              },
            },
          },
        },
        example: {
          match: 'all',
          conditions: [
            { source: 'plan', operator: 'is', value: 'option-team' },
            { source: 'seats', operator: 'gte', value: 10 },
          ],
        },
      },
      Error: {
        type: 'object',
        properties: {
          status: { type: 'string', example: 'fail' },
          message: { type: 'string' },
          errors: { type: 'object', additionalProperties: true },
          code: {
            type: 'string',
            description:
              'A stable name for the errors of the public form endpoints, so a client can show its own (translated) text: FORM_CLOSED, REQUIRED_FIELDS, TURNSTILE_FAILED, TURNSTILE_UNAVAILABLE, FILES_UNAVAILABLE, UPLOAD_TOO_LARGE, UPLOAD_TYPE_NOT_ALLOWED, UPLOAD_EMPTY, UPLOADS_UNAVAILABLE. Absent on other errors.',
          },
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
      ResponseSummary: {
        type: 'object',
        properties: {
          total: { type: 'integer' },
          firstResponseAt: {
            type: 'string',
            format: 'date-time',
            nullable: true,
          },
          lastResponseAt: {
            type: 'string',
            format: 'date-time',
            nullable: true,
          },
          timeZone: { type: 'string', example: 'UTC' },
          perDay: {
            type: 'array',
            description:
              'The last 30 days, oldest first, ending today; days without responses have count 0',
            items: {
              type: 'object',
              properties: {
                date: { type: 'string', example: '2026-12-29' },
                count: { type: 'integer' },
              },
            },
          },
          questions: {
            type: 'array',
            description:
              'Questions of the form in form order, then questions that were removed from it',
            items: { $ref: '#/components/schemas/QuestionSummary' },
          },
          questionsTruncated: { type: 'boolean' },
        },
      },
      QuestionSummary: {
        type: 'object',
        description:
          'Which of options, numbers, dates, latest and files is present depends on `kind`.',
        properties: {
          key: { type: 'string' },
          elementId: { type: 'string', nullable: true },
          type: { type: 'string', example: 'multi-choice' },
          kind: {
            type: 'string',
            enum: ['choice', 'number', 'date', 'text', 'files'],
          },
          question: { type: 'string', description: 'Plain text' },
          inForm: {
            type: 'boolean',
            description: 'False when the question is no longer in the form',
          },
          answered: {
            type: 'integer',
            description: 'Responses that did not leave the question empty',
          },
          options: {
            type: 'array',
            description:
              'kind "choice": the options of the form in form order (0 when never chosen), then other answers by count. Switches and checkboxes count as Yes and No.',
            items: {
              type: 'object',
              properties: {
                label: { type: 'string' },
                count: { type: 'integer' },
              },
            },
          },
          moreOptions: {
            type: 'integer',
            description: 'Distinct answers that are not listed in options',
          },
          numbers: {
            type: 'object',
            nullable: true,
            description: 'kind "number"; null when no answer is a number',
            properties: {
              count: { type: 'integer' },
              min: { type: 'number' },
              max: { type: 'number' },
              average: { type: 'number' },
              median: { type: 'number' },
            },
          },
          dates: {
            type: 'object',
            nullable: true,
            description: 'kind "date"; null when no answer is a date',
            properties: {
              earliest: { type: 'string', format: 'date-time' },
              latest: { type: 'string', format: 'date-time' },
            },
          },
          latest: {
            type: 'array',
            description: 'kind "text": the latest answers, newest first',
            items: {
              type: 'object',
              properties: {
                answer: { type: 'string', description: 'Plain text' },
                submittedAt: { type: 'string', format: 'date-time' },
              },
            },
          },
          files: {
            type: 'object',
            description: 'kind "files"',
            properties: {
              count: { type: 'integer' },
              responses: { type: 'integer' },
            },
          },
        },
      },
      SubmissionSettings: {
        type: 'object',
        properties: {
          turnstileEnabled: {
            type: 'boolean',
            description:
              'Submissions need a Cloudflare Turnstile token (enforced only while the server has Turnstile keys)',
          },
          turnstileAvailable: {
            type: 'boolean',
            description: 'False when the server has no Turnstile keys',
          },
          maxResponses: {
            type: 'integer',
            minimum: 1,
            maximum: 1000000,
            nullable: true,
            description: 'The form closes once it has this many responses',
          },
          closesAt: {
            type: 'string',
            format: 'date-time',
            nullable: true,
            description: 'The form closes at this moment',
          },
          closedMessage: {
            type: 'string',
            maxLength: 500,
            nullable: true,
            description: 'Shown to visitors while the form is closed',
          },
          defaultClosedMessage: { type: 'string' },
          thankYouMessage: {
            type: 'string',
            maxLength: 500,
            nullable: true,
            description:
              'Plain text shown after a response was submitted, instead of the default',
          },
          defaultThankYouMessage: { type: 'string' },
          redirectUrl: {
            type: 'string',
            format: 'uri',
            maxLength: 2048,
            nullable: true,
            description:
              'Respondents are sent to this http(s) address after submitting; it wins over thankYouMessage',
          },
          allowAnotherResponse: {
            type: 'boolean',
            description:
              'Offer a "Submit another response" link after submitting (default true)',
          },
          language: {
            type: 'string',
            enum: ['auto', 'en', 'bn'],
            description:
              "Language of the form page's own texts (buttons, messages; never the questions). 'auto' (default) follows the respondent's browser",
          },
          responseCount: { type: 'integer' },
          closedReason: {
            type: 'string',
            enum: ['inactive', 'date', 'limit'],
            nullable: true,
            description: 'Why the form takes no responses right now',
          },
        },
      },
      SubmissionSettingsResponse: {
        type: 'object',
        properties: {
          status: { type: 'string', example: 'success' },
          data: {
            type: 'object',
            properties: {
              settings: { $ref: '#/components/schemas/SubmissionSettings' },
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
      UploadedFile: {
        type: 'object',
        description:
          'A file stored for a "file-upload" element. Stored answers of that element are a list of these.',
        properties: {
          id: {
            type: 'string',
            description: 'Random server-generated id',
            example: '3f1c9a0d5b7e4c2a8d6f0b1e2a3c4d5e',
          },
          name: {
            type: 'string',
            description: 'Sanitised original file name',
          },
          size: { type: 'integer', description: 'Bytes' },
          type: { type: 'string', example: 'application/pdf' },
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
        description:
          'Body: `{ "name", "elements": [{ "id", "type", "label", "required", "options"?, "fileUpload"?, "visibility"? }] }`. Each element may carry `visibility`, a rule that shows it only for certain answers (see the `VisibilityRule` schema). The shape of a rule is validated (400 otherwise); a rule that does not fit the form, for example because its source element was deleted, is accepted and ignored: the element is then always shown.\n\nAn element of type `page-break` splits the form into steps: the elements after it are the next step and its `label`, when not empty, is the title of that step. It is never a question: it is stored with `required: false` and without `visibility`, whatever is sent.',
        security: [{ bearerAuth: [] }],
        responses: {
          201: { description: 'Created' },
          400: {
            description:
              'No name or elements, or an element has invalid file upload settings or an invalid visibility rule',
            content: errorContent,
          },
        },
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
        description:
          'Public. Besides the form itself the answer has `closed` (the form takes no responses right now: switched off, past its closing time or full), `closedMessage` (the text to show while closed, otherwise null), `customClosedMessage` (the same, but null when the owner wrote no text of their own), `language` (the language of the texts of the page itself: `auto` for the browser language of the respondent, or `en` / `bn`) and `turnstileRequired` (a submission needs a Turnstile token). The limits themselves are only visible to the owner. `afterSubmit` says what the form page does once a response was sent: `{ message, redirectUrl, allowAnother }`, where `message` is plain text or null for the default, and `redirectUrl` is null or the http(s) address the owner stored.',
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
        description:
          'Owner only. Body: any of `name`, `isActive` and `elements`. Elements are checked as on creation, including their `visibility` rules (see the `VisibilityRule` schema); send an element without `visibility`, or with null, to remove its rule.',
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
        summary: 'List responses for a form (owner only)',
        description:
          'Without `page`, every response of the form is returned (`data.responses`). With `page`, one page is returned, newest first, together with `data.total`, `data.page` and `data.pageSize`.',
        security: [{ bearerAuth: [] }],
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            schema: { type: 'string' },
          },
          {
            name: 'page',
            in: 'query',
            description: 'Zero-based page number; turns pagination on',
            schema: { type: 'integer', minimum: 0 },
          },
          {
            name: 'pageSize',
            in: 'query',
            schema: { type: 'integer', minimum: 1, maximum: 100, default: 20 },
          },
        ],
        responses: {
          200: { description: 'OK' },
          400: { description: 'Invalid page or pageSize' },
          404: { description: 'Not found, or not your form' },
        },
      },
      post: {
        tags: ['Form Responses'],
        summary: 'Submit a response to a form',
        description:
          'Public, limited to 100 requests per 10 minutes per IP address (`SUBMIT_RATE_LIMIT`). Body: `{ "response": [{ "elementId", "elementType", "question", "answer" }] }`. For a `file-upload` element `elementId` is required and `answer` is the list of ids returned by the upload endpoint (at most the number of files the element allows). The server replaces it with the stored file details.\n\nThe server applies the conditional logic of the form (the `visibility` rules of its elements) to the submitted answers, with the same code as the form page: answers to elements that are hidden for these answers are dropped and not stored, and every element that is shown and `required` must have an answer (not null, empty text, an empty list or `false`), otherwise the request is refused with 400 and `errors.response` names the elements. Answers are matched to elements by `elementId`, and the answer to a choice question to its options by label. Steps (`page-break` elements) make no difference to this: all answers are sent in one request, and an entry for a page break is dropped.\n\nOptional fields next to `response`: `turnstileToken` (required when the form has `turnstileRequired`; verified with Cloudflare), and the two spam traps the form page sends: `website` (a hidden field that must stay empty) and `elapsedMs` (milliseconds the form was on screen). A request with a filled `website` or an `elapsedMs` under 1000 gets the usual 201 answer, but nothing is stored and no notification is sent.',
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            schema: { type: 'string' },
          },
        ],
        responses: {
          201: { description: 'Created' },
          400: {
            description:
              "The form is closed (the message is the owner's closed message), the Turnstile token is missing or invalid, a required question that is shown has no answer, or the attached files are not valid",
            content: errorContent,
          },
          404: { description: 'Not found' },
          429: { description: 'Too many responses from this address' },
          503: {
            description:
              'The Turnstile token could not be verified with Cloudflare; the response was not stored',
            content: errorContent,
          },
        },
      },
    },
    '/forms/protection-config': {
      get: {
        tags: ['Form Limits & Protection'],
        summary: 'Spam protection of this server (for the public form page)',
        description:
          'Public. `turnstileSiteKey` is the Cloudflare Turnstile site key to render the widget with, or null when the server has no Turnstile keys. The secret key is never sent.',
        responses: {
          200: {
            description: 'OK',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    status: { type: 'string', example: 'success' },
                    data: {
                      type: 'object',
                      properties: {
                        turnstileSiteKey: { type: 'string', nullable: true },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
    '/forms/{id}/submission-settings': {
      get: {
        tags: ['Form Limits & Protection'],
        summary: 'Get the limits and spam protection of a form (owner only)',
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
                  $ref: '#/components/schemas/SubmissionSettingsResponse',
                },
              },
            },
          },
          404: { description: 'Not found, or not your form' },
        },
      },
      patch: {
        tags: ['Form Limits & Protection'],
        summary: 'Change the limits and spam protection of a form (owner only)',
        description:
          'Only the fields that are sent change. null removes a limit; an empty or null closedMessage or thankYouMessage brings back the default text, and an empty or null redirectUrl removes the redirect. redirectUrl must be an absolute http:// or https:// address without a user name or password. turnstileEnabled can only be turned on when the server has Turnstile keys. The response limit is exact: a slot is taken atomically before a response is stored, so concurrent submissions cannot exceed it.',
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
                  turnstileEnabled: { type: 'boolean' },
                  maxResponses: {
                    type: 'integer',
                    minimum: 1,
                    maximum: 1000000,
                    nullable: true,
                  },
                  closesAt: {
                    type: 'string',
                    format: 'date-time',
                    nullable: true,
                  },
                  closedMessage: {
                    type: 'string',
                    maxLength: 500,
                    nullable: true,
                  },
                  thankYouMessage: {
                    type: 'string',
                    maxLength: 500,
                    nullable: true,
                  },
                  redirectUrl: {
                    type: 'string',
                    format: 'uri',
                    maxLength: 2048,
                    nullable: true,
                  },
                  allowAnotherResponse: { type: 'boolean' },
                  language: { type: 'string', enum: ['auto', 'en', 'bn'] },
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
                  $ref: '#/components/schemas/SubmissionSettingsResponse',
                },
              },
            },
          },
          400: { description: 'Validation failed (see errors)' },
          404: { description: 'Not found, or not your form' },
        },
      },
    },
    '/forms/{id}/responses/summary': {
      get: {
        tags: ['Form Responses'],
        summary: 'Summary of all responses of a form (owner only)',
        description:
          'Computed in the database, so it stays small however many responses there are. Answers are grouped by element id, so a question keeps its numbers when its wording changes; answers stored without an element id are matched to the current question with the same type and wording, or else grouped by type and wording. At most 100 questions, 50 options per choice question and the 5 latest text answers (300 characters each) are returned.',
        security: [{ bearerAuth: [] }],
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            schema: { type: 'string' },
          },
          {
            name: 'tz',
            in: 'query',
            description:
              'IANA time zone the days of `perDay` are counted in (default UTC)',
            schema: { type: 'string', example: 'Asia/Dhaka' },
          },
        ],
        responses: {
          200: {
            description: 'OK',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    status: { type: 'string', example: 'success' },
                    data: {
                      type: 'object',
                      properties: {
                        summary: {
                          $ref: '#/components/schemas/ResponseSummary',
                        },
                      },
                    },
                  },
                },
              },
            },
          },
          400: { description: 'Unknown time zone' },
          404: { description: 'Not found, or not your form' },
        },
      },
    },
    '/forms/upload-config': {
      get: {
        tags: ['File Uploads'],
        summary: 'Upload limits of this server (for the form builder)',
        responses: {
          200: {
            description: 'OK',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    status: { type: 'string', example: 'success' },
                    data: {
                      type: 'object',
                      properties: {
                        maxFileSizeMb: { type: 'integer', example: 5 },
                        maxFiles: { type: 'integer', example: 5 },
                        kinds: {
                          type: 'array',
                          items: {
                            type: 'string',
                            enum: ['images', 'pdf', 'documents'],
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
    '/forms/{id}/uploads/{elementId}': {
      post: {
        tags: ['File Uploads'],
        summary: 'Upload one file for a "file-upload" element of a form',
        description:
          'Public and rate limited (30 per 10 minutes per IP). The form must be active and `elementId` must be one of its file-upload elements. Allowed: jpg, png, gif, webp, pdf, docx, xlsx, pptx, odt, limited further by the kinds the element allows. Extension, declared type and content must agree. The returned `id` goes into the `answer` list of that element when the response is submitted; files that are never submitted are deleted after a day.',
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            schema: { type: 'string' },
          },
          {
            name: 'elementId',
            in: 'path',
            required: true,
            schema: { type: 'string' },
          },
        ],
        requestBody: {
          required: true,
          content: {
            'multipart/form-data': {
              schema: {
                type: 'object',
                required: ['file'],
                properties: { file: { type: 'string', format: 'binary' } },
              },
            },
          },
        },
        responses: {
          201: {
            description: 'Stored',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    status: { type: 'string', example: 'success' },
                    data: {
                      type: 'object',
                      properties: {
                        file: { $ref: '#/components/schemas/UploadedFile' },
                      },
                    },
                  },
                },
              },
            },
          },
          400: {
            description:
              'Closed form, no file, or more than one file / extra fields',
            content: errorContent,
          },
          404: {
            description: 'No such form or file-upload element',
            content: errorContent,
          },
          413: {
            description: 'Larger than the element or the server allows',
            content: errorContent,
          },
          415: {
            description:
              'Type not allowed, or the content does not match the type',
            content: errorContent,
          },
          429: { description: 'Too many uploads from this IP' },
          507: {
            description: 'The server-wide storage limit is reached',
            content: errorContent,
          },
        },
      },
    },
    '/forms/{id}/responses/{responseId}/files/{fileId}': {
      get: {
        tags: ['File Uploads'],
        summary: 'Download a file attached to a response (form owner only)',
        description:
          'Always sent with `Content-Disposition: attachment` and `X-Content-Type-Options: nosniff`. There is no public URL for uploaded files.',
        security: [{ bearerAuth: [] }],
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            schema: { type: 'string' },
          },
          {
            name: 'responseId',
            in: 'path',
            required: true,
            schema: { type: 'string' },
          },
          {
            name: 'fileId',
            in: 'path',
            required: true,
            schema: { type: 'string', pattern: '^[a-f0-9]{32}$' },
          },
        ],
        responses: {
          200: {
            description: 'The file',
            content: {
              'application/octet-stream': {
                schema: { type: 'string', format: 'binary' },
              },
            },
          },
          401: { description: 'Not signed in', content: errorContent },
          404: {
            description: 'No such file, or the form belongs to another account',
            content: errorContent,
          },
        },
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
