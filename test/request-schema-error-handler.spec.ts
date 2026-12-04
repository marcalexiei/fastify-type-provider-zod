import type { FastifyInstance } from 'fastify';
import Fastify from 'fastify';
import { beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod/v4';

import type { ZodTypeProvider } from '../src/index.ts';
import {
  createSerializerCompiler,
  createValidatorCompiler,
  hasZodFastifySchemaValidationErrors,
} from '../src/index.ts';

describe('response schema with custom error handler', () => {
  let app: FastifyInstance;

  beforeAll(async () => {
    const REQUEST_SCHEMA = z.object({
      name: z.string(),
    });

    app = Fastify();
    app.setValidatorCompiler(createValidatorCompiler());
    app.setSerializerCompiler(createSerializerCompiler());

    app.after(() => {
      app
        .withTypeProvider<ZodTypeProvider>()
        .route({
          method: 'POST',
          url: '/',
          schema: {
            body: REQUEST_SCHEMA,
          },
          handler: (req, res) => {
            res.send({
              name: req.body.name,
            });
          },
        })
        .route({
          method: 'GET',
          url: '/',
          schema: {
            querystring: REQUEST_SCHEMA,
          },
          handler: (req, res) => {
            res.send({
              name: req.query.name,
            });
          },
        })
        .route({
          method: 'GET',
          url: '/no-schema',
          schema: undefined,
          handler: (_req, res) => {
            res.send({
              status: 'ok',
            });
          },
        });
    });
    app.setErrorHandler((err, req, reply) => {
      if (hasZodFastifySchemaValidationErrors(err)) {
        return reply.code(400).send({
          error: 'Response Validation Error',
          message: `Request ${err.validationContext} doesn't match the schema`,
          statusCode: 400,
          details: {
            issues: err.validation,
            method: req.method,
            url: req.url,
          },
        });
      }
      throw err;
    });

    await app.ready();

    return async (): Promise<void> => {
      await app.close();
    };
  });

  it('returns 400 and custom error on body validation error', async () => {
    const response = await app.inject().post('/').body({
      surname: 'dummy',
    });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchInlineSnapshot(`
      {
        "details": {
          "issues": [
            {
              "instancePath": "/name",
              "keyword": "invalid_type",
              "message": "Invalid input: expected string, received undefined",
              "params": {
                "expected": "string",
              },
              "schemaPath": "#/name/invalid_type",
            },
          ],
          "method": "POST",
          "url": "/",
        },
        "error": "Response Validation Error",
        "message": "Request body doesn't match the schema",
        "statusCode": 400,
      }
    `);
  });
});
