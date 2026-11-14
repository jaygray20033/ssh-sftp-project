import { StatusCodes, ReasonPhrases } from 'http-status-codes'

import { ValidationErrorItem } from '@common/types/response.type'

export class AppError extends Error {
  constructor(
    public statusCode: number,
    message: string,
    public isOperational = true,
    public errors?: ValidationErrorItem[]
  ) {
    super(message)
    Error.captureStackTrace(this, this.constructor)
  }
}

export class BadRequestError extends AppError {
  constructor(message: string = ReasonPhrases.BAD_REQUEST, errors?: ValidationErrorItem[]) {
    super(StatusCodes.BAD_REQUEST, message, true, errors)
  }
}

export class UnauthorizedError extends AppError {
  constructor(message: string = ReasonPhrases.UNAUTHORIZED) {
    super(StatusCodes.UNAUTHORIZED, message)
  }
}

export class ForbiddenError extends AppError {
  constructor(message: string = ReasonPhrases.FORBIDDEN, errors?: ValidationErrorItem[]) {
    super(StatusCodes.FORBIDDEN, message, true, errors)
  }
}

export class NotFoundError extends AppError {
  constructor(message: string = ReasonPhrases.NOT_FOUND) {
    super(StatusCodes.NOT_FOUND, message)
  }
}

export class ConflictError extends AppError {
  constructor(message: string = ReasonPhrases.CONFLICT, errors?: ValidationErrorItem[]) {
    super(StatusCodes.CONFLICT, message, true, errors)
  }
}

export class BadGatewayError extends AppError {
  constructor(message: string = ReasonPhrases.BAD_GATEWAY, errors?: ValidationErrorItem[]) {
    super(StatusCodes.BAD_GATEWAY, message, true, errors)
  }
}

export class ValidationError extends AppError {
  constructor(public override errors: ValidationErrorItem[]) {
    super(StatusCodes.UNPROCESSABLE_ENTITY, ReasonPhrases.UNPROCESSABLE_ENTITY, true, errors)
  }
}
