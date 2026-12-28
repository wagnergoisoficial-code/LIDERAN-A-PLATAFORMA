const { getPrismaClient } = require('../../config/database');
const { AccountRestrictedError } = require('../errors/AppError');
const { locale, tr } = require('../i18n');

const formatDate = (date) => new Date(date).toLocaleDateString(locale());
const withReason = (message, reason) => (reason ? tr('{0} Motivo: {1}', message, reason) : message);

// Garante que a conta pode ser usada. Suspensões vencidas são levantadas automaticamente.
const assertAccountActive = async (user) => {
  if (!user || user.status === 'active' || !user.status) return user;

  if (user.status === 'suspended') {
    if (user.suspendedUntil && new Date(user.suspendedUntil) <= new Date()) {
      await getPrismaClient().user.update({
        where: { id: user.id },
        data: { status: 'active', suspendedUntil: null, statusReason: null },
      });
      return { ...user, status: 'active', suspendedUntil: null, statusReason: null };
    }
    throw new AccountRestrictedError(withReason(
      user.suspendedUntil ? tr('Sua conta está suspensa até {0}.', formatDate(user.suspendedUntil)) : tr('Sua conta está suspensa.'),
      user.statusReason
    ));
  }

  if (user.status === 'blocked') {
    throw new AccountRestrictedError(withReason(tr('Sua conta foi bloqueada.'), user.statusReason));
  }

  if (user.status === 'pending_authorization') {
    throw new AccountRestrictedError(tr('Sua conta aguarda a autorização do seu responsável.'));
  }

  return user;
};

module.exports = { assertAccountActive };
