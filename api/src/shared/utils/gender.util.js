// Masculino ou feminino: perguntado no cadastro (e no feed, a quem já tinha conta).
// Serve para mostrar os cargos na forma certa e para o Projeto Ester (só meninas).
const { ValidationError } = require('../errors/AppError');
const { tr } = require('../i18n');

const GENDERS = ['masculino', 'feminino'];

/** 'Feminino ' → 'feminino'. Vazio → null (ou erro, se obrigatório); outro valor → erro. */
const normalizeGender = (value, { required = false } = {}) => {
  if (value === undefined || value === null || value === '') {
    if (required) throw new ValidationError(tr('Escolha masculino ou feminino'));
    return null;
  }
  const gender = String(value).trim().toLowerCase();
  if (!GENDERS.includes(gender)) throw new ValidationError(tr('Escolha masculino ou feminino'));
  return gender;
};

module.exports = { GENDERS, normalizeGender };
