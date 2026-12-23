const { ValidationError } = require('../../../shared/errors/AppError');
const { plainText } = require('../../../shared/utils/mentions');

const MAX_LENGTH = 1000;

class CreateCommentDto {
  constructor(data = {}) {
    this.content = typeof data.content === 'string' ? data.content.trim() : '';
    this.postId = data.postId;
    this.userId = data.userId;
  }

  validate() {
    if (!this.content) {
      throw new ValidationError('Escreva um comentário');
    }

    if (plainText(this.content).length > MAX_LENGTH || this.content.length > MAX_LENGTH * 2) {
      throw new ValidationError(`O comentário pode ter no máximo ${MAX_LENGTH} caracteres`);
    }

    return true;
  }
}

module.exports = CreateCommentDto;
