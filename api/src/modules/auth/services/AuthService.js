const bcrypt = require('bcrypt');
const { titlesOf, panelsOf } = require('../../../shared/utils/cargo-titles');
const JwtUtil = require('../../../shared/utils/jwt.util');
const { getPrismaClient } = require('../../../config/database');
const { hasCargo } = require('../../../shared/utils/church.util');
const { ageFrom } = require('../../../shared/utils/minor.util');
const { assertAccountActive } = require('../../../shared/utils/account-status.util');
const guardianService = require('../../guardians/guardian.service');
const RegisterMemberDto = require('../dtos/RegisterMemberDto');
const { notifyUser, notifyUsers } = require('../../../shared/utils/notifier');
const cargoTitles = require('../../cargos/cargo-title.service');
const {
  ConflictError,
  AuthenticationError,
  NotFoundError,
  ForbiddenError,
  ValidationError,
} = require('../../../shared/errors/AppError');
const { perLang, tr, trData } = require('../../../shared/i18n');

// Authentication service with business logic
class AuthService {
  constructor(userRepository) {
    this.userRepository = userRepository;
  }

  async register(registerDto) {
    const existingUser = await this.userRepository.findByEmail(registerDto.email);

    if (existingUser) {
      throw new ConflictError(tr('Este e-mail já está cadastrado'));
    }

    const hashedPassword = await bcrypt.hash(registerDto.password, 10);

    const user = await this.userRepository.create({
      name: registerDto.name,
      email: registerDto.email,
      password: hashedPassword,
      role: registerDto.role,
      ...(registerDto.birthDate && { birthDate: registerDto.birthDate, age: ageFrom(registerDto.birthDate) }),
      ...(registerDto.gender && { gender: registerDto.gender }),
      ...(registerDto.language && { language: registerDto.language }),
    });

    const admins = await getPrismaClient().user.findMany({ where: { role: 'admin' }, select: { id: true } });
    await notifyUsers(admins.map((a) => a.id), perLang(() => ({
      type: 'leader_signup',
      title: tr('Novo líder na Fourux'),
      body: tr('{0} criou uma conta de líder ({1})', user.name, user.email),
      linkId: user.id,
      linkType: 'admin_user',
    })));

    return this.formatAuthResponse(user, this.signToken(user));
  }

  async login(loginDto) {
    const user = await this.userRepository.findByEmail(loginDto.email);

    if (!user) {
      throw new AuthenticationError(tr('E-mail ou senha inválidos'));
    }

    const isPasswordValid = await bcrypt.compare(loginDto.password, user.password);

    if (!isPasswordValid) {
      throw new AuthenticationError(tr('E-mail ou senha inválidos'));
    }

    // Só depois da senha certa se revela que a conta está suspensa, bloqueada ou à espera dos pais
    const activeUser = await assertAccountActive(user);

    return this.formatAuthResponse(activeUser, this.signToken(activeUser));
  }

  // Dados atuais do utilizador com um token renovado
  async me(userId) {
    const user = await this.userRepository.findById(userId);

    if (!user) {
      throw new AuthenticationError(tr('Sessão inválida. Faça login novamente.'));
    }

    return this.formatAuthResponse(user, this.signToken(user));
  }

  // Um líder cadastra um membro numa comunidade que gere.
  // Menores de 18 anos ficam ligados a um responsável e à espera da autorização dos pais.
  async registerMember(registerMemberDto, requester) {
    const prisma = getPrismaClient();
    const church = await prisma.church.findUnique({ where: { id: registerMemberDto.churchId } });

    if (!church) {
      throw new NotFoundError(tr('Comunidade não encontrada'));
    }

    if (!hasCargo(requester, church, 'secretario')) {
      throw new ForbiddenError(tr('Apenas a liderança e a secretaria desta comunidade podem cadastrar membros'));
    }

    const existingUser = await this.userRepository.findByEmail(registerMemberDto.email);

    if (existingUser) {
      throw new ConflictError(tr('Este e-mail já está cadastrado'));
    }

    // Menor cadastrado pela liderança: fica ligado ao responsável, à espera da autorização dos pais.
    // Menor de 13 a 17 anos que criou a conta sozinho (convite ou QR): entra direto, sem responsável.
    const minor = registerMemberDto.age < 18;
    const needsGuardian = minor && !registerMemberDto.selfSignup;
    const hashedPassword = await bcrypt.hash(registerMemberDto.password, 10);

    return prisma.$transaction(async (tx) => {
      const guardian = needsGuardian ? await guardianService.resolveGuardian(tx, registerMemberDto.guardian, requester) : null;

      const user = await tx.user.create({
        data: {
          name: registerMemberDto.name,
          email: registerMemberDto.email,
          password: hashedPassword,
          churchId: church.id,
          role: 'member',
          leaderId: requester.id,
          birthDate: registerMemberDto.birthDate,
          age: registerMemberDto.age,
          gender: registerMemberDto.gender || null,
          title: registerMemberDto.title,
          location: registerMemberDto.location,
          status: needsGuardian ? 'pending_authorization' : 'active',
          // Só o próprio jovem escolhe: quando é a liderança que cadastra, o feed pergunta
          ...(registerMemberDto.selfSignup && registerMemberDto.language && { language: registerMemberDto.language }),
        },
      });

      if (guardian) {
        await guardianService.link(tx, user.id, guardian.account.id, guardian.relationship);
      }

      return {
        user: this.formatUser(user),
        pendingAuthorization: needsGuardian,
        guardian: guardian
          ? { id: guardian.account.id, name: guardian.account.name, email: guardian.account.email, created: guardian.created }
          : null,
      };
    });
  }

  // Link de convite: só vale para comunidades de líderes verificados
  async findInvite(code) {
    const prisma = getPrismaClient();
    const church = typeof code === 'string' && code.length >= 8
      ? await prisma.church.findUnique({ where: { inviteCode: code } })
      : null;
    const leader = church?.leaderID ? await prisma.user.findUnique({ where: { id: church.leaderID } }) : null;
    if (!church || !leader || (leader.role !== 'admin' && !leader.leaderVerifiedAt)) {
      throw new NotFoundError(tr('Este convite não é válido. Peça um link novo ao seu líder.'));
    }
    return { church, leader };
  }

  async inviteInfo(code) {
    const { church } = await this.findInvite(code);
    return { church: { name: church.name, title: church.title || null }, congregations: await this.congregationsOf(church.id) };
  }

  // As igrejas da comunidade (Sede, Waterbury, Chicopee…), para o jovem dizer de qual é no cadastro
  async congregationsOf(churchId) {
    return getPrismaClient().congregation.findMany({ where: { churchId }, select: { id: true, name: true }, orderBy: { name: 'asc' } });
  }

  // "De qual igreja você é?" é obrigatória quando a comunidade tem igrejas: assim os pontos já contam para a igreja certa.
  // Confere antes de criar a conta (nada fica pela metade).
  async congregationForSignup(churchId, congregationId) {
    const list = await this.congregationsOf(churchId);
    if (!list.length) return null;
    const found = list.find((c) => c.id === String(congregationId || ''));
    if (!found) throw new ValidationError(tr('Escolha de qual igreja você é'));
    return found.id;
  }

  // Quem se regista pelo convite entra logo na comunidade, a partir de 13 anos.
  // Menores de 13 anos: o líder cadastra com o responsável.
  async registerByInvite(code, data) {
    const { church, leader } = await this.findInvite(code);
    const { guardian, cargoTitle, congregationId, ...rest } = data || {};
    const dto = new RegisterMemberDto({ ...rest, churchId: church.id });
    dto.selfSignup = true; // a partir de 13 anos o jovem cria a conta sozinho
    dto.validate();
    const congregation = await this.congregationForSignup(church.id, congregationId);

    let { user } = await this.registerMember(dto, leader);
    if (congregation) {
      user = await getPrismaClient().user.update({ where: { id: user.id }, data: { congregationId: congregation } });
    }
    await notifyUser(leader.id, perLang(() => ({
      type: 'member_joined',
      title: tr('{0} entrou pelo link de convite', user.name),
      body: church.name,
      linkId: user.id,
      linkType: 'member',
    })));
    // "Qual é o seu cargo?" respondido no cadastro: vira pedido para a liderança (a conta já está criada)
    let saved = user;
    if (cargoTitle) {
      try {
        const answer = await cargoTitles.requestTitle({ ...user, churchId: church.id }, cargoTitle);
        saved = { ...user, cargoRequest: answer.cargoRequest, cargoAskedAt: new Date() };
      } catch (error) {
        console.error('Não foi possível registar o cargo pedido no cadastro:', error.message);
      }
    }
    return this.formatAuthResponse(saved, this.signToken(saved));
  }

  // Antes do cadastro pelo QR: numa chamada geral, a lista de igrejas para a pergunta "De qual igreja você é?"
  async checkInSignupInfo(rollCallId, { ticket, token } = {}) {
    const checkin = require('../../congregations/checkin.service');
    const call = await checkin.callForTicket(rollCallId, { ticket, token });
    return { congregations: call.congregationId ? [] : await this.congregationsOf(call.churchId) };
  }

  // Criar a conta pelo QR do culto: entra na comunidade da chamada e a presença já conta.
  // Na chamada de uma igreja (Sede, Waterbury…), a pessoa já fica nessa igreja.
  async registerByCheckIn(rollCallId, data) {
    const checkin = require('../../congregations/checkin.service');
    const points = require('../../points/points.service');
    const { ticket, token, guardian, cargoTitle, congregationId, ...rest } = data || {};
    const call = await checkin.callForTicket(rollCallId, { ticket, token });
    const prisma = getPrismaClient();
    const church = await prisma.church.findUnique({ where: { id: call.churchId } });
    const leader = church?.leaderID ? await prisma.user.findUnique({ where: { id: church.leaderID } }) : null;
    if (!church || !leader || (leader.role !== 'admin' && !leader.leaderVerifiedAt)) {
      throw new NotFoundError(tr('Esta comunidade ainda não aceita cadastros pelo QR. Fale com o seu líder.'));
    }
    const dto = new RegisterMemberDto({ ...rest, churchId: church.id });
    dto.selfSignup = true; // a partir de 13 anos o jovem cria a conta sozinho
    dto.validate();
    // Chamada de uma igreja: a pessoa fica nela. Chamada geral: ela diz de qual igreja é.
    const congregation = call.congregationId || await this.congregationForSignup(church.id, congregationId);

    const { user } = await this.registerMember(dto, leader);
    let saved = user;
    if (congregation) {
      saved = await prisma.user.update({ where: { id: user.id }, data: { congregationId: congregation } });
    }
    await prisma.rollCallPresence.create({ data: { rollCallId: call.id, userId: user.id } }).catch(() => {});
    const award = await points.award({ userId: user.id, action: 'presenca', refId: call.id, day: new Date(call.date).toISOString().slice(0, 10) });
    await notifyUser(leader.id, perLang(() => ({
      type: 'member_joined',
      title: tr('{0} criou a conta pelo QR do culto', user.name),
      body: church.name,
      linkId: user.id,
      linkType: 'member',
    })));
    return { ...this.formatAuthResponse(saved, this.signToken(saved)), checkIn: { title: trData(call.title), points: award?.points || 0, congregation: award?.congregation || null } };
  }

  signToken(user) {
    return JwtUtil.sign({
      id: user.id,
      email: user.email,
      role: user.role,
      churchId: user.churchId,
    });
  }

  formatUser(user) {
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      churchId: user.churchId,
      profileImage: user.profileImage || null,
      title: user.title || null,
      status: user.status || 'active',
      leaderVerified: !!user.leaderVerifiedAt,
      cargo: user.cargo || null,
      cargoTitle: user.cargoTitle || null,
      // Até 3 cargos; cada cargo com painel abre o seu painel
      cargoTitles: titlesOf(user),
      cargos: panelsOf(user),
      cargoRequest: user.cargoRequest || null,
      cargoAsked: !!user.cargoAskedAt,
      congregationId: user.congregationId || null,
      birthDate: user.birthDate || null,
      gender: user.gender || null,
      language: user.language || null,
    };
  }

  formatAuthResponse(user, token) {
    return { user: this.formatUser(user), token };
  }
}

module.exports = AuthService;
