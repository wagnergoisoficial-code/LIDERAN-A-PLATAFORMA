const { ValidationError } = require('../../../shared/errors/AppError');
const ValidationUtil = require('../../../shared/utils/validation.util');
const { tr } = require('../../../shared/i18n');

// Login DTO with validation
class LoginDto {
  constructor(data = {}) {
    this.email = typeof data.email === 'string' ? data.email.trim() : data.email;
    this.password = data.password;
  }

  validate() {
    if (ValidationUtil.isEmpty(this.email)) {
      throw new ValidationError(tr('Informe o e-mail'));
    }

    if (!ValidationUtil.validateEmail(this.email)) {
      throw new ValidationError(tr('E-mail inválido'));
    }

    if (ValidationUtil.isEmpty(this.password)) {
      throw new ValidationError(tr('Informe a senha'));
    }

    return true;
  }
}

module.exports = LoginDto;
