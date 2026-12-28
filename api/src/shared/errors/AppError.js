// Global error classes for structured error handling
const { trData, trKey } = require('../i18n');

class AppError extends Error {
  constructor(message, statusCode = 500, code) {
    // As mensagens guardadas em constantes são traduzidas aqui; as de tr() já vêm traduzidas
    super(trData(message));
    this.statusCode = statusCode;
    this.code = code;
    this.timestamp = new Date();
    Error.captureStackTrace(this, this.constructor);
  }
}

class ValidationError extends AppError {
  constructor(message) {
    super(message, 400);
    this.name = 'ValidationError';
  }
}

class AuthenticationError extends AppError {
  constructor(message = 'Unauthorized') {
    super(message, 401);
    this.name = 'AuthenticationError';
  }
}

class AuthorizationError extends AppError {
  constructor(message = 'Forbidden') {
    super(message, 403);
    this.name = 'AuthorizationError';
  }
}

class ForbiddenError extends AuthorizationError {
  constructor(message = trKey('Você não tem permissão para esta ação')) {
    super(message);
    this.name = 'ForbiddenError';
  }
}

// Conta suspensa, bloqueada ou à espera da autorização dos pais (o site termina a sessão)
class AccountRestrictedError extends AppError {
  constructor(message) {
    super(message, 403, 'ACCOUNT_RESTRICTED');
    this.name = 'AccountRestrictedError';
  }
}

class NotFoundError extends AppError {
  constructor(message = 'Resource not found') {
    super(message, 404);
    this.name = 'NotFoundError';
  }
}

class ConflictError extends AppError {
  constructor(message = 'Resource already exists') {
    super(message, 409);
    this.name = 'ConflictError';
  }
}

module.exports = {
  AppError,
  ValidationError,
  AuthenticationError,
  AuthorizationError,
  ForbiddenError,
  AccountRestrictedError,
  NotFoundError,
  ConflictError,
};
