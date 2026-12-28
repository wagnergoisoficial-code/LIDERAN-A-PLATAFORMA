const { ValidationError } = require('../../../shared/errors/AppError');
const { tr } = require('../../../shared/i18n');

class CreateDevotionalDto {
  constructor(data = {}) {
    this.title = typeof data.title === 'string' ? data.title.trim() : '';
    this.content = typeof data.content === 'string' ? data.content.trim() : '';
    this.verse = typeof data.verse === 'string' && data.verse.trim() ? data.verse.trim() : null;
  }

  validate() {
    if (this.title.length < 3) {
      throw new ValidationError(tr('O título deve ter pelo menos 3 caracteres'));
    }

    if (this.content.length < 10) {
      throw new ValidationError(tr('A reflexão deve ter pelo menos 10 caracteres'));
    }

    return true;
  }
}

module.exports = CreateDevotionalDto;
