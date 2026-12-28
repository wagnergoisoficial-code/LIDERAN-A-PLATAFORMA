const { normalizeGender } = require('../../../shared/utils/gender.util');
const { ValidationError } = require('../../../shared/errors/AppError');
const ValidationUtil = require('../../../shared/utils/validation.util');
const { ageFrom, MINOR_AGE } = require('../../../shared/utils/minor.util');
const { tr, trKey, isLang } = require('../../../shared/i18n');

const PASSWORD_RULE_MESSAGE = trKey('A senha deve ter pelo menos 8 caracteres, com letra maiúscula, minúscula e número');

// Register DTO with validation
// O registo público cria sempre uma conta de líder: o cargo enviado pelo cliente é ignorado.
class RegisterDto {
  constructor(data = {}) {
    this.name = typeof data.name === 'string' ? data.name.trim() : data.name;
    this.email = typeof data.email === 'string' ? data.email.trim() : data.email;
    this.password = data.password;
    this.confirmPassword = data.confirmPassword;
    this.birthDate = data.birthDate ? new Date(data.birthDate) : null;
    this.gender = data.gender;
    // O idioma em que a pessoa fez o cadastro (sem ele, o feed pergunta)
    this.language = isLang(data.language) ? data.language : null;
    this.role = 'leader';
  }

  validate() {
    this.gender = normalizeGender(this.gender);

    if (ValidationUtil.isEmpty(this.name)) {
      throw new ValidationError(tr('Informe o nome'));
    }

    if (this.name.length < 2) {
      throw new ValidationError(tr('O nome deve ter pelo menos 2 caracteres'));
    }

    if (ValidationUtil.isEmpty(this.email)) {
      throw new ValidationError(tr('Informe o e-mail'));
    }

    if (!ValidationUtil.validateEmail(this.email)) {
      throw new ValidationError(tr('E-mail inválido'));
    }

    if (ValidationUtil.isEmpty(this.password)) {
      throw new ValidationError(tr('Informe a senha'));
    }

    if (!ValidationUtil.validatePassword(this.password)) {
      throw new ValidationError(PASSWORD_RULE_MESSAGE);
    }

    if (this.password !== this.confirmPassword) {
      throw new ValidationError(tr('As senhas não conferem'));
    }

    if (this.birthDate) {
      if (Number.isNaN(this.birthDate.getTime()) || this.birthDate > new Date()) {
        throw new ValidationError(tr('Data de nascimento inválida'));
      }
      if (ageFrom(this.birthDate) < MINOR_AGE) {
        throw new ValidationError(tr('O cadastro de líder é só para maiores de 18 anos'));
      }
    }

    return true;
  }
}

RegisterDto.PASSWORD_RULE_MESSAGE = PASSWORD_RULE_MESSAGE;

module.exports = RegisterDto;
