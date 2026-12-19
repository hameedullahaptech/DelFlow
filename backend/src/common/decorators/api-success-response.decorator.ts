import { applyDecorators, type Type } from '@nestjs/common';
import { ApiExtraModels, ApiResponse, getSchemaPath } from '@nestjs/swagger';

type ResponseModel = Type<unknown> | readonly Type<unknown>[] | undefined;

export function ApiSuccessResponse(
  model: ResponseModel,
  description = 'Successful response',
  status = 200,
): MethodDecorator & ClassDecorator {
  let dataSchema: Record<string, unknown> | undefined;
  if (Array.isArray(model) && model.length > 0) {
    dataSchema = { type: 'array', items: { $ref: getSchemaPath(model[0]) } };
  } else if (typeof model === 'function') {
    dataSchema = { $ref: getSchemaPath(model) };
  }

  const models = Array.isArray(model) ? [...model] : model ? [model] : [];

  return applyDecorators(
    ...(models.length > 0 ? [ApiExtraModels(...models)] : []),
    ApiResponse({
      status,
      description,
      schema: {
        type: 'object',
        properties: {
          statusCode: { type: 'integer', example: status },
          ...(dataSchema ? { data: dataSchema } : {}),
          requestId: { type: 'string', format: 'uuid' },
          timestamp: { type: 'string', format: 'date-time' },
        },
      },
    }),
  );
}
