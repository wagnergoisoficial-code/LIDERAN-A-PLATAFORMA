const { AuthorizationError } = require('../errors/AppError');
const { tr } = require('../i18n');

// Role-based authorization middleware
const roleMiddleware = (...allowedRoles) => {
  return (req, res, next) => {
    if (!req.user) {
      return next(new AuthorizationError(tr('Usuário não autenticado')));
    }

    if (!allowedRoles.includes(req.user.role)) {
      return next(
        new AuthorizationError(
          allowedRoles.includes('leader')
            ? tr('Apenas líderes podem realizar esta ação')
            : tr('Você não tem permissão para esta ação')
        )
      );
    }

    next();
  };
};

module.exports = roleMiddleware;
