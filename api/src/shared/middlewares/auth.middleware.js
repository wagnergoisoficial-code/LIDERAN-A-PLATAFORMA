const jwt = require('jsonwebtoken');
const { panelsOf } = require('../utils/cargo-titles');
const config = require('../../config/environment');
const { getPrismaClient } = require('../../config/database');
const { AuthenticationError } = require('../errors/AppError');
const { assertAccountActive } = require('../utils/account-status.util');
const { tr } = require('../i18n');
const activity = require('../../modules/activity/activity.service');

// Authentication middleware
// O token só identifica o utilizador: comunidade e cargo são lidos da base de dados
// a cada pedido, para não ficarem desatualizados (ex.: líder que acabou de criar a comunidade).
const authMiddleware = async (req, res, next) => {
  try {
    const token = req.headers.authorization?.split(' ')[1];

    if (!token) {
      throw new AuthenticationError(tr('Sessão não encontrada. Faça login novamente.'));
    }

    const decoded = jwt.verify(token, config.jwt.secret);
    const user = await getPrismaClient().user.findUnique({
      where: { id: decoded.id },
      select: {
        id: true, name: true, email: true, role: true, churchId: true, profileImage: true,
        birthDate: true, age: true, gender: true, language: true, status: true, cargo: true, cargoTitle: true, cargoTitles: true, congregationId: true, suspendedUntil: true, statusReason: true, leaderVerifiedAt: true, lastActiveAt: true,
      },
    });

    if (!user) {
      throw new AuthenticationError(tr('Sessão inválida. Faça login novamente.'));
    }

    // Contas suspensas, bloqueadas ou à espera da autorização dos pais deixam de ter acesso de imediato
    req.user = await assertAccountActive(user);
    // Os painéis que a pessoa abre (o dado direto e os dos seus até 3 cargos)
    req.user.cargos = panelsOf(user);
    // Última atividade (no máximo a cada 5 minutos; nunca atrasa nem derruba o pedido)
    activity.touch(req.user);
    delete req.user.lastActiveAt;
    next();
  } catch (error) {
    if (error instanceof jwt.TokenExpiredError) {
      next(new AuthenticationError(tr('Sessão expirada. Faça login novamente.')));
    } else if (error instanceof jwt.JsonWebTokenError) {
      next(new AuthenticationError(tr('Sessão inválida. Faça login novamente.')));
    } else {
      next(error);
    }
  }
};

module.exports = authMiddleware;
