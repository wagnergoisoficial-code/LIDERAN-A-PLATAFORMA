const { Prisma } = require('@prisma/client');
const { AppError } = require('../errors/AppError');
const { tr, inLang } = require('../i18n');

// Converte erros conhecidos (Prisma, JSON inválido) em respostas claras
const normalizeError = (err) => {
  if (err instanceof AppError) return err;

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'P2025') return new AppError(tr('Registro não encontrado'), 404);
    if (err.code === 'P2002') return new AppError(tr('Este registro já existe'), 409);
    if (err.code === 'P2003') return new AppError(tr('Referência inválida'), 400);
  }

  if (err instanceof Prisma.PrismaClientValidationError) {
    return new AppError(tr('Dados inválidos'), 400);
  }

  if (err.type === 'entity.parse.failed') {
    return new AppError(tr('Corpo da requisição inválido'), 400);
  }

  if (err.type === 'entity.too.large') {
    return new AppError(tr('Conteúdo demasiado grande'), 413);
  }

  // Em produção, erros inesperados não revelam detalhes internos
  const status = err.statusCode || err.status || 500;
  if (status >= 500 && process.env.NODE_ENV === 'production') {
    return new AppError(tr('Erro interno do servidor'), 500);
  }

  return new AppError(err.message || tr('Erro interno do servidor'), status);
};

// Global error handling middleware
const errorMiddleware = (err, req, res, next) => {
  // Um corpo inválido falha antes de o idioma do pedido ser lido: aí vale o cabeçalho
  const error = inLang(req.lang || req.headers?.['x-idioma'], () => normalizeError(err));

  if (error.statusCode >= 500) {
    console.error(err);
  }

  const response = {
    success: false,
    message: error.message,
    statusCode: error.statusCode,
    ...(error.code && { code: error.code }),
    timestamp: error.timestamp,
  };

  // Include stack trace only in development
  if (process.env.NODE_ENV === 'development') {
    response.stack = err.stack;
  }

  res.status(error.statusCode).json(response);
};

module.exports = errorMiddleware;
