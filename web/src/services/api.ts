import { tr, lang, type Lang } from '../lib/i18n';
/**
 * API Service following the Youth Church Portal integration guide
 */

// A API está no mesmo servidor que as páginas (server.mjs): o endereço é relativo
const BASE_URL = (process.env.NEXT_PUBLIC_API_URL || '/api').replace(/\/+$/, '');

export const TOKEN_KEY = 'auth_token';
export const USER_KEY = 'auth_user';

const getHeaders = () => {
  const token = localStorage.getItem(TOKEN_KEY);
  return {
    'Content-Type': 'application/json',
    'X-Idioma': lang,
    ...(token && { 'Authorization': `Bearer ${token}` })
  };
};

const getHeadersWithoutContentType = () => {
  const token = localStorage.getItem(TOKEN_KEY);
  return {
    'X-Idioma': lang,
    ...(token && { 'Authorization': `Bearer ${token}` })
  };
};

// Motivo mostrado no login quando a conta é suspensa, bloqueada ou aguarda os pais
export const RESTRICTED_KEY = 'account_restricted';
// Avisa a barra lateral de que o número de mensagens privadas não lidas mudou
export const UNREAD_MESSAGES_EVENT = 'unread-messages-changed';

// Sessão expirada, inválida ou conta restrita: limpa os dados e volta ao login
const endSession = (reason?: string) => {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
  if (reason) {
    try { sessionStorage.setItem(RESTRICTED_KEY, reason); } catch { /* sem armazenamento */ }
  }
  if (!window.location.pathname.startsWith('/login')) window.location.href = '/login';
};

const handleResponse = async (response: Response) => {
  let data: any = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }

  if (!response.ok) {
    if (response.status === 401 && localStorage.getItem(TOKEN_KEY)) endSession();
    if (response.status === 403 && data?.code === 'ACCOUNT_RESTRICTED' && localStorage.getItem(TOKEN_KEY)) endSession(data.message);
    throw {
      message: data?.message || data?.error || tr('Ocorreu um erro na requisição'),
      statusCode: response.status,
      data
    };
  }
  return data;
};

// Marca deste aparelho (aleatória, guardada no navegador): conta repetida no mesmo celular não vira fruto na Árvore
const DEVICE_KEY = 'fx_device';
export const deviceId = () => {
  try {
    let id = localStorage.getItem(DEVICE_KEY);
    if (!id) {
      id = ((window.crypto as any)?.randomUUID?.() || `${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`).replace(/[^A-Za-z0-9_-]/g, '');
      localStorage.setItem(DEVICE_KEY, id as string);
    }
    return id as string;
  } catch {
    return '';
  }
};
const withDevice = (init: RequestInit = {}): RequestInit => ({ ...init, headers: { ...getHeaders(), 'X-Device': deviceId() } });

const request = (path: string, init: RequestInit = {}) =>
  fetch(`${BASE_URL}${path}`, { headers: getHeaders(), ...init })
    .catch(() => { throw { message: tr('Não foi possível conectar ao servidor'), statusCode: 0 }; })
    .then(handleResponse)
    .then((data) => {
      // Ação feita (publicar, comentar, votar…): o aviso de pontos confere se o total subiu
      if (init.method && init.method !== 'GET') window.dispatchEvent(new CustomEvent('fourux:mutated', { detail: { path } }));
      return data;
    });

export const api = {
  // Tesouraria: campanhas com termómetro e "Já doei"
  getActiveCampaigns: () => request('/treasury/campaigns'),
  getAllCampaigns: () => request('/treasury/campaigns/all'),
  createCampaign: (data: { title: string; goal: string; description?: string; endsAt?: string }) =>
    request('/treasury/campaigns', { method: 'POST', body: JSON.stringify(data) }),
  updateCampaign: (id: string, data: any) => request(`/treasury/campaigns/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  getMyDonationClaims: () => request('/treasury/claims/mine'),
  createDonationClaim: (data: { amount: string; campaignId?: string; note?: string }, proof?: File | null) => {
    const form = new FormData();
    form.append('amount', data.amount);
    if (data.campaignId) form.append('campaignId', data.campaignId);
    if (data.note) form.append('note', data.note);
    if (proof) form.append('proof', proof);
    return request('/treasury/claims', { method: 'POST', headers: getHeadersWithoutContentType(), body: form });
  },
  getDonationClaims: (status = 'pending') => request(`/treasury/claims?status=${status}`),
  confirmDonationClaim: (id: string, data: { amount?: string; category?: string } = {}) =>
    request(`/treasury/claims/${id}/confirm`, { method: 'POST', body: JSON.stringify(data) }),
  rejectDonationClaim: (id: string, reason: string) =>
    request(`/treasury/claims/${id}/reject`, { method: 'POST', body: JSON.stringify({ reason }) }),
  // O comprovante vem com a sessão (não é uma imagem pública)
  getDonationProof: async (id: string): Promise<{ url: string; type: string } | null> => {
    try {
      const res = await fetch(`${BASE_URL}/treasury/claims/${id}/proof`, { headers: getHeadersWithoutContentType() });
      if (!res.ok) return null;
      const blob = await res.blob();
      return { url: URL.createObjectURL(blob), type: blob.type };
    } catch {
      return null;
    }
  },

  // Igrejas da comunidade (ex.: Sede, Waterbury, Chicopee) e o campeonato de presença entre elas
  getCongregations: () => request('/congregations'),
  getCongregationRanking: (month?: string) => request(`/congregations/ranking${month ? `?month=${month}` : ''}`),
  chooseMyCongregation: (congregationId: string) =>
    request('/congregations/mine', { method: 'PUT', body: JSON.stringify({ congregationId }) }),
  createCongregation: (name: string) => request('/congregations', { method: 'POST', body: JSON.stringify({ name }) }),
  renameCongregation: (id: string, name: string) => request(`/congregations/${id}`, { method: 'PUT', body: JSON.stringify({ name }) }),
  // Pontuar junto com outra igreja no placar (null: sozinha)
  setCongregationScoreWith: (id: string, targetId: string | null) => request(`/congregations/${id}/score-with`, { method: 'PUT', body: JSON.stringify({ targetId }) }),
  deleteCongregation: (id: string) => request(`/congregations/${id}`, { method: 'DELETE' }),
  setMemberCongregation: (memberId: string, congregationId: string | null) =>
    request(`/congregations/members/${memberId}`, { method: 'PUT', body: JSON.stringify({ congregationId }) }),

  // Plano de leitura do ano
  getBiblePlan: () => request('/bible/plan'),
  chooseBiblePlan: (kind: 'nt' | 'biblia') => request('/bible/plan', { method: 'PUT', body: JSON.stringify({ kind }) }),
  leaveBiblePlan: () => request('/bible/plan', { method: 'DELETE' }),
  getBibleMedals: (userId: string) => request(`/bible/medals/${encodeURIComponent(userId)}`),
  // Bíblia pessoal: grifos e anotações (só a própria pessoa os vê)
  getBibleMarks: (book?: string, chapter?: number) =>
    request(book ? `/bible/marks?book=${encodeURIComponent(book)}&chapter=${chapter}` : '/bible/marks'),

  // reading: a língua em que a pessoa está a ler (pode ser outra que a da plataforma)
  highlightBibleVerses: (book: string, chapter: number, verses: number[], color: string | null, reading: Lang) =>
    request('/bible/marks/highlight', { method: 'PUT', body: JSON.stringify({ book, chapter, verses, color, lang: reading }) }),

  annotateBibleVerse: (book: string, chapter: number, verse: number, note: string, reading: Lang) =>
    request('/bible/marks/note', { method: 'PUT', body: JSON.stringify({ book, chapter, verse, note, lang: reading }) }),

  // Áudio do capítulo. recorded: a gravação de uma pessoa, quando essa língua tem (uma só parte, com url);
  // sem ela, as partes da voz do Google
  getBibleAudioPlan: (book: string, chapter: number, reading: Lang, recorded: boolean) =>
    request(`/bible/audio/${encodeURIComponent(book)}/${chapter}/plan?lang=${reading}${recorded ? '&gravacao=1' : ''}`),
  // null: a voz do servidor não está disponível
  getBibleAudio: async (book: string, chapter: number, part: number, reading: Lang): Promise<Blob | null> => {
    try {
      const res = await fetch(`${BASE_URL}/bible/audio/${encodeURIComponent(book)}/${chapter}?part=${part}&lang=${reading}`, { headers: getHeadersWithoutContentType() });
      if (!res.ok || !(res.headers.get('Content-Type') || '').startsWith('audio/')) return null;
      return await res.blob();
    } catch {
      return null;
    }
  },

  // Auth
  register: (data: any) => 
    request(`/auth/register`, {
      method: 'POST',
      body: JSON.stringify(data)
    }),

  login: (data: any) => 
    request(`/auth/login`, {
      method: 'POST',
      body: JSON.stringify(data)
    }),

  // Dados atuais do utilizador + token renovado
  me: () =>
    request('/auth/me'),

  // Português ou inglês, guardado na conta: vale em qualquer aparelho e nos avisos do celular
  setLanguage: (language: 'pt' | 'en') =>
    request('/users/language', { method: 'PUT', body: JSON.stringify({ language }) }),

  // Users
  getUsers: () => 
    request(`/users`),

  getUser: (id: string) => 
    request(`/users/${id}`),

  getUserProfile: (id: string) =>
    request(`/users/${id}`),

  updateUserProfile: (data: any) =>
    request(`/users/profile`, {
      method: 'PUT',
      body: JSON.stringify(data)
    }),

  uploadProfileImage: (file: File) => {
    const formData = new FormData();
    formData.append('image', file);
    return request(`/users/profile/avatar`, {
      method: 'PUT',
      headers: getHeadersWithoutContentType(),
      body: formData
    });
  },

  createUser: (data: any) =>
    request(`/users`, {
      method: 'POST',
      body: JSON.stringify(data)
    }),

  // Social Links
  addSocialLink: (data: any) =>
    request(`/users/social-links`, {
      method: 'POST',
      body: JSON.stringify(data)
    }),

  getSocialLinks: (userId: string) =>
    request(`/users/${userId}/social-links`),

  removeSocialLink: (linkId: string) =>
    request(`/users/social-links/${linkId}`, {
      method: 'DELETE',
    }),

  // Achievements
  getAchievements: (userId: string) =>
    request(`/users/${userId}/achievements`),

  // Block Users
  blockUser: (blockedId: string) =>
    request(`/users/block/${blockedId}`, {
      method: 'POST',
    }),

  unblockUser: (blockedId: string) =>
    request(`/users/block/${blockedId}`, {
      method: 'DELETE',
    }),

  getBlockedUsers: () =>
    request(`/users/blocked`),

  // Posts
  createPost: (data: any, imageFile?: File) => {
    if (imageFile) {
      // Use FormData for multipart upload
      const formData = new FormData();
      formData.append('content', data.content || '');
      // Campos da doação (tipo, local e coordenadas), quando existem
      Object.entries(data).forEach(([key, value]) => {
        if (key !== 'content' && value !== undefined && value !== null && value !== '') formData.append(key, String(value));
      });
      formData.append('image', imageFile);

      return request(`/posts`, {
        method: 'POST',
        headers: getHeadersWithoutContentType(),
        body: formData
      });
    } else {
      // Use JSON for text-only posts
      return request(`/posts`, {
        method: 'POST',
        body: JSON.stringify(data)
      });
    }
  },

  // Feed paginado: a resposta traz nextCursor quando há mais publicações
  getPosts: (cursor?: string) =>
    request(`/posts${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`),

  addComment: (postId: string, data: any) => 
    request(`/posts/${postId}/comment`, {
      method: 'POST',
      body: JSON.stringify(data)
    }),

  deletePost: (postId: string) =>
    request(`/posts/${postId}`, { method: 'DELETE' }),

  deleteComment: (postId: string, commentId: string) =>
    request(`/posts/${postId}/comments/${commentId}`, { method: 'DELETE' }),

  // Devotionals
  createDevotional: (data: any) => 
    request(`/devotionals`, {
      method: 'POST',
      body: JSON.stringify(data)
    }),

  getDevotionals: () => 
    request(`/devotionals`),

  markDevotionalInactive: (devotionalId: string) =>
    request(`/devotionals/${devotionalId}/inactive`, {
      method: 'PUT',
    }),

  reactivateDevotional: (devotionalId: string) =>
    request(`/devotionals/${devotionalId}/reactivate`, {
      method: 'PUT',
    }),

  deleteDevotional: (devotionalId: string) =>
    request(`/devotionals/${devotionalId}`, { method: 'DELETE' }),

  // Churches/Communities
  createChurch: (data: any) =>
    request(`/churches`, {
      method: 'POST',
      body: JSON.stringify(data)
    }),

  getChurch: (churchId: string) =>
    request(`/churches/${churchId}`),

  getMyChurches: () =>
    request(`/churches/leader/my-churches`),

  activateChurch: (churchId: string) =>
    request(`/churches/${churchId}/activate`, { method: 'POST' }),

  updateChurch: (churchId: string, data: any) =>
    request(`/churches/${churchId}`, {
      method: 'PUT',
      body: JSON.stringify(data)
    }),

  deleteChurch: (churchId: string) =>
    request(`/churches/${churchId}`, {
      method: 'DELETE',
    }),

  getChurchMembers: (churchId: string) =>
    request(`/churches/${churchId}/members`),

  registerMemberInChurch: (data: any) =>
    request(`/auth/register-member`, {
      method: 'POST',
      body: JSON.stringify(data)
    }),

  updateChurchMember: (churchId: string, memberId: string, data: any) =>
    request(`/churches/${churchId}/members/${memberId}`, {
      method: 'PUT',
      body: JSON.stringify(data)
    }),

  removeMemberFromChurch: (churchId: string, memberId: string) =>
    request(`/churches/${churchId}/members/${memberId}`, {
      method: 'DELETE',
    }),

  getChurchMemberStats: (churchId: string) =>
    request(`/churches/${churchId}/member-stats`),

  // Chat
  getMessages: (limit: number = 50, lastMessageId?: string) => {
    const params = new URLSearchParams({ limit: limit.toString() });
    if (lastMessageId) {
      params.append('lastMessageId', lastMessageId);
    }
    return request(`/chat/messages?${params}`);
  },

  sendMessage: (content: string) =>
    request(`/chat/messages`, {
      method: 'POST',
      body: JSON.stringify({ content })
    }),

  deleteMessage: (messageId: string) =>
    request(`/chat/messages/${messageId}`, {
      method: 'DELETE',
    }),

  // Post Reactions
  reactToPost: (postId: string, type: string) =>
    request(`/posts/${postId}/react`, {
      method: 'POST',
      body: JSON.stringify({ type })
    }),

  removeReaction: (postId: string, type: string) =>
    request(`/posts/${postId}/react`, {
      method: 'DELETE',
      body: JSON.stringify({ type })
    }),

  setDonated: (postId: string, donated: boolean) =>
    request(`/posts/${postId}/donated`, { method: 'PATCH', body: JSON.stringify({ donated }) }),

  pinPost: (postId: string, isPinned: boolean) =>
    request(`/posts/${postId}/pin`, {
      method: 'PATCH',
      body: JSON.stringify({ isPinned })
    }),

  // Events
  getEvents: () =>
    request(`/events`),

  createEvent: (data: any) =>
    request(`/events`, {
      method: 'POST',
      body: JSON.stringify(data)
    }),

  updateEvent: (id: string, data: any) =>
    request(`/events/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data)
    }),

  deleteEvent: (id: string) =>
    request(`/events/${id}`, {
      method: 'DELETE',
    }),

  rsvpEvent: (id: string, status: string) =>
    request(`/events/${id}/rsvp`, {
      method: 'POST',
      body: JSON.stringify({ status })
    }),

  // Prayer Requests
  getPrayerRequests: () =>
    request(`/prayers`),

  createPrayerRequest: (data: any) =>
    request(`/prayers`, {
      method: 'POST',
      body: JSON.stringify(data)
    }),

  prayForRequest: (id: string) =>
    request(`/prayers/${id}/pray`, {
      method: 'POST',
    }),

  unprayForRequest: (id: string) =>
    request(`/prayers/${id}/pray`, {
      method: 'DELETE',
    }),

  markPrayerAnswered: (id: string) =>
    request(`/prayers/${id}/answered`, {
      method: 'PATCH',
    }),

  deletePrayerRequest: (id: string) =>
    request(`/prayers/${id}`, {
      method: 'DELETE',
    }),

  // Polls
  getPolls: () =>
    request(`/polls`),

  createPoll: (data: any) =>
    request(`/polls`, {
      method: 'POST',
      body: JSON.stringify(data)
    }),

  votePoll: (pollId: string, optionId: string) =>
    request(`/polls/${pollId}/vote`, {
      method: 'POST',
      body: JSON.stringify({ optionId })
    }),

  deletePoll: (id: string) =>
    request(`/polls/${id}`, {
      method: 'DELETE',
    }),

  // Notifications
  getNotifications: () =>
    request(`/notifications`),

  markNotificationRead: (id: string) =>
    request(`/notifications/${id}/read`, {
      method: 'PATCH',
    }),

  markAllNotificationsRead: () =>
    request(`/notifications/read-all`, {
      method: 'PATCH',
    }),

  // Devotional Likes
  likeDevotional: (id: string) =>
    request(`/devotionals/${id}/like`, {
      method: 'POST',
    }),

  // Search
  // Conversas privadas
  getConversations: () =>
    request('/conversations'),

  // Números dos ícones (Mensagens e Feed) desde o que a pessoa já viu
  getBadges: (chatSince: string, feedSince: string) =>
    request(`/badges?chatSince=${encodeURIComponent(chatSince)}&feedSince=${encodeURIComponent(feedSince)}`),

  startConversation: (userId: string) =>
    request('/conversations', { method: 'POST', body: JSON.stringify({ userId }) }),

  getConversationMessages: (conversationId: string, after?: string) =>
    request(`/conversations/${conversationId}/messages${after ? `?after=${encodeURIComponent(after)}` : ''}`),

  sendDirectMessage: (conversationId: string, content: string) =>
    request(`/conversations/${conversationId}/messages`, { method: 'POST', body: JSON.stringify({ content }) }),

  deleteDirectMessage: (conversationId: string, messageId: string) =>
    request(`/conversations/${conversationId}/messages/${messageId}`, { method: 'DELETE' }),

  markConversationRead: (conversationId: string) =>
    request(`/conversations/${conversationId}/read`, { method: 'POST' }).then(res => {
      window.dispatchEvent(new Event(UNREAD_MESSAGES_EVENT));
      return res;
    }),

  // Área do responsável
  getGuardianChildren: () =>
    request('/guardian/children'),

  getChildConversation: (minorId: string, conversationId: string) =>
    request(`/guardian/children/${minorId}/conversations/${conversationId}`),

  authorizeChild: (minorId: string) =>
    request(`/guardian/children/${minorId}/authorize`, { method: 'POST' }),

  // Verificação de líderes
  getMyVerification: () => request(`/leader-verification/me`),

  submitVerification: (fields: Record<string, string>, identity: File, leadership: File) => {
    const form = new FormData();
    Object.entries(fields).forEach(([key, value]) => form.append(key, value));
    form.append('identity', identity);
    form.append('leadership', leadership);
    return request(`/leader-verification`, { method: 'POST', headers: getHeadersWithoutContentType(), body: form });
  },

  getVerifications: (status?: string) =>
    request(`/leader-verification${status ? `?status=${status}` : ''}`),

  // Administração da plataforma (só o administrador)
  getAdminOverview: () => request('/admin/overview'),
  getAdminChurches: () => request('/admin/churches'),
  getAdminUsers: (q = '', page = 1) => request(`/admin/users?${new URLSearchParams({ q, page: String(page) })}`),
  sendAdminMessage: (userId: string, text: string) =>
    request(`/admin/users/${userId}/message`, { method: 'POST', body: JSON.stringify({ text }) }),
  // Recuperar a senha: a liderança gera o link; o jovem cria a senha nova
  createPasswordLink: (userId: string) => request(`/auth/password-reset/link/${encodeURIComponent(userId)}`, { method: 'POST' }),
  checkPasswordLink: (token: string) => request(`/auth/password-reset/check?t=${encodeURIComponent(token)}`),
  usePasswordLink: (token: string, password: string) => request('/auth/password-reset/use', { method: 'POST', body: JSON.stringify({ token, password }) }),
  deleteUserAsAdmin: (userId: string, reason = '') =>
    request(`/admin/users/${userId}`, { method: 'DELETE', body: JSON.stringify({ confirm: 'EXCLUIR', reason }) }),
  moderateAsAdmin: (userId: string, body: { action: 'suspend' | 'block' | 'reactivate' | 'revoke_verification' | 'make_member'; days?: number; reason?: string; churchId?: string }) =>
    request(`/admin/users/${userId}/moderation`, { method: 'POST', body: JSON.stringify(body) }),

  reviewVerification: (id: string, status: 'approved' | 'rejected', reason?: string) =>
    request(`/leader-verification/${id}`, { method: 'PATCH', body: JSON.stringify({ status, reason }) }),

  // Os documentos são privados: vêm com o token e abrem como ficheiro local
  getVerificationDocument: async (id: string) => {
    const res = await fetch(`${BASE_URL}/leader-verification/documents/${id}`, { headers: getHeadersWithoutContentType() });
    if (!res.ok) throw new Error(tr('Não foi possível abrir o documento'));
    return res.blob();
  },

  getPost: (id: string) => request(`/posts/${id}`),
  // Marcar pessoas
  getTagPeople: () => request('/tags/people'),
  // Pontos de cada jovem (liderança e secretaria)
  getMemberPoints: () => request('/points/members'),
  // Meu dia: o que a própria pessoa fez e o que faltou (últimos 7 dias)
  getMyDay: (day?: string) => request(`/points/day${day ? `?d=${encodeURIComponent(day)}` : ''}`),
  // Jogos: Quiz da Bíblia
  getQuiz: () => request('/games/quiz'),
  // Conquista de Canaã: a semana em andamento e se a minha igreja está jogando
  getCanaa: () => request('/games/canaa'),
  startQuiz: (level: number) => request('/games/quiz/rounds', { method: 'POST', body: JSON.stringify({ level }) }),
  getQuizQuestion: (roundId: string) => request(`/games/quiz/rounds/${encodeURIComponent(roundId)}/question`),
  answerQuiz: (roundId: string, choice: number | null) => request(`/games/quiz/rounds/${encodeURIComponent(roundId)}/answer`, { method: 'POST', body: JSON.stringify({ choice }) }),
  getMemberPointsDetail: (id: string) => request(`/points/members/${encodeURIComponent(id)}`),
  getUserTags: (userId: string) => request(`/tags/user/${encodeURIComponent(userId)}`),
  untag: (id: string) => request(`/tags/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  // Painéis por cargo (sempre na comunidade ativa)
  setCargo: (memberId: string, cargo: string | null) =>
    request(`/panel/cargos/${memberId}`, { method: 'PUT', body: JSON.stringify({ cargo }) }),
  getFinance: (month?: string) => request(`/panel/finance${month ? `?month=${month}` : ''}`),
  createFinance: (data: any) => request('/panel/finance', { method: 'POST', body: JSON.stringify(data) }),
  deleteFinance: (id: string) => request(`/panel/finance/${id}`, { method: 'DELETE' }),
  getDocuments: () => request('/panel/documents'),
  createDocument: (form: FormData) =>
    request('/panel/documents', { method: 'POST', body: form, headers: getHeadersWithoutContentType() }),
  deleteDocument: (id: string) => request(`/panel/documents/${id}`, { method: 'DELETE' }),
  getDocumentFile: async (id: string) => {
    const res = await fetch(`${BASE_URL}/panel/documents/${id}/file`, { headers: getHeadersWithoutContentType() });
    if (!res.ok) throw new Error(tr('Não foi possível abrir o arquivo'));
    return res.blob();
  },
  // Doações pela app: todos veem; a tesouraria configura (o QR vai como imagem)
  getDonations: () => request('/panel/donations'),
  saveDonations: (data: any) => request('/panel/donations', { method: 'PUT', body: JSON.stringify(data) }),
  uploadDonationQr: (file: File) => {
    const form = new FormData();
    form.append('image', file);
    return request('/panel/donations/qr', { method: 'POST', body: form, headers: getHeadersWithoutContentType() });
  },
  // Cargo escolhido no cadastro: o pedido e a aprovação da liderança
  requestCargoTitle: (title: string) => request('/cargos/request', { method: 'POST', body: JSON.stringify({ title }) }),
  getCargoRequests: () => request('/cargos/requests'),
  approveCargoRequest: (memberId: string) => request(`/cargos/requests/${memberId}/approve`, { method: 'POST' }),
  rejectCargoRequest: (memberId: string) => request(`/cargos/requests/${memberId}/reject`, { method: 'POST' }),
  clearCargoTitle: (memberId: string) => request(`/cargos/title/${memberId}`, { method: 'DELETE' }),
  addCargoTitle: (memberId: string, title: string) => request(`/cargos/members/${memberId}/titles`, { method: 'POST', body: JSON.stringify({ title }) }),
  removeCargoTitle: (memberId: string, title: string) => request(`/cargos/members/${memberId}/titles/${encodeURIComponent(title)}`, { method: 'DELETE' }),
  // Vértice: ideias com votação e post especial no topo do feed
  getIdeas: () => request('/vertice/ideas'),
  createIdea: (data: { title: string; description?: string }) => request('/vertice/ideas', { method: 'POST', body: JSON.stringify(data) }),
  voteIdea: (id: string, value: boolean) => request(`/vertice/ideas/${id}/vote`, { method: 'POST', body: JSON.stringify({ value }) }),
  decideIdea: (id: string, status: 'yes' | 'no', note: string) =>
    request(`/vertice/ideas/${id}/decide`, { method: 'POST', body: JSON.stringify({ status, note }) }),
  deleteIdea: (id: string) => request(`/vertice/ideas/${id}`, { method: 'DELETE' }),
  getVerticeHighlight: () => request('/vertice/highlight'),
  createVerticeHighlight: (data: { content: string; color: string }) =>
    request('/vertice/highlight', { method: 'POST', body: JSON.stringify(data) }),
  endVerticeHighlight: (id: string) => request(`/vertice/highlight/${id}/end`, { method: 'POST' }),
  // Campeonato das igrejas: placar do mês e pontos por ler a Bíblia
  getScoreboard: (month?: string) => request(`/points/scoreboard${month ? `?month=${month}` : ''}`),
  getChampion: () => request('/points/champion'),
  sendChampionNotice: (all: boolean) => request('/points/champion/notice', { method: 'POST', body: JSON.stringify({ all }) }),
  getMyPoints: () => request('/points/me'),
  markBibleRead: (book: string, chapter: number) => request('/points/bible', { method: 'POST', body: JSON.stringify({ book, chapter }) }),
  // Visitantes do culto (o visitante não tem conta; a secretaria confirma)
  registerVisitor: (data: { rollCallId: string; ticket: string; name: string; invitedBy?: string }) =>
    request('/attendance/visitor', { method: 'POST', body: JSON.stringify(data) }),
  registerByCheckIn: (data: any) => request('/attendance/register', { method: 'POST', body: JSON.stringify(data) }),
  getCheckInSignupInfo: (data: { rollCallId: string; ticket: string }) =>
    request('/attendance/register-info', { method: 'POST', body: JSON.stringify(data) }),
  getVisitors: () => request('/panel/visitors'),
  confirmVisitor: (id: string, invitedById: string | null) =>
    request(`/panel/visitors/${id}/confirm`, { method: 'POST', body: JSON.stringify({ invitedById }) }),
  rejectVisitor: (id: string) => request(`/panel/visitors/${id}/reject`, { method: 'POST' }),
  addVisitor: (rollCallId: string, data: { name: string; invitedById?: string | null }) =>
    request(`/panel/attendance/${rollCallId}/visitors`, { method: 'POST', body: JSON.stringify(data) }),
  // Palavra profética: direto no PV
  sendProphetic: (data: { userId: string; content: string; verse?: { book: string; chapter: number; verse: number } }) =>
    request('/conversations/prophetic', { method: 'POST', body: JSON.stringify(data) }),
  // Pergunta do dia e palavra-código da live
  // Versão publicada (muda a cada publicação): serve para uma página aberta saber que ficou antiga
  getVersion: () => request('/version', { cache: 'no-store' }),
  getDailyQuestion: () => request('/engage/daily-question'),
  // Chama Viva
  // Stories de 24 horas
  getStories: () => request('/stories'),
  getStoryMusic: () => request('/stories/music'),
  getStoryMusicSuggestions: () => request('/stories/music/suggestions'),
  searchStoryMusic: (q: string) => request(`/stories/music/search?q=${encodeURIComponent(q)}`),
  createStory: (data: { text?: string; bg?: string; musicSource?: string; musicId?: string; tags?: string[] }, image?: File) => {
    if (image) {
      const form = new FormData();
      if (data.text) form.append('text', data.text);
      if (data.tags?.length) form.append('tags', JSON.stringify(data.tags));
      if (data.musicSource && data.musicId) { form.append('musicSource', data.musicSource); form.append('musicId', data.musicId); }
      form.append('image', image);
      return request('/stories', { method: 'POST', headers: getHeadersWithoutContentType(), body: form });
    }
    return request('/stories', { method: 'POST', body: JSON.stringify(data) });
  },
  viewStory: (id: string) => request(`/stories/${encodeURIComponent(id)}/view`, { method: 'POST' }),
  getStoryViews: (id: string) => request(`/stories/${encodeURIComponent(id)}/views`),
  deleteStory: (id: string) => request(`/stories/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  reactStory: (id: string, type: string) => request(`/stories/${encodeURIComponent(id)}/reactions`, { method: 'POST', body: JSON.stringify({ type }) }),
  unreactStory: (id: string, type: string) => request(`/stories/${encodeURIComponent(id)}/reactions/${encodeURIComponent(type)}`, { method: 'DELETE' }),
  getStoryComments: (id: string) => request(`/stories/${encodeURIComponent(id)}/comments`),
  commentStory: (id: string, text: string) => request(`/stories/${encodeURIComponent(id)}/comments`, { method: 'POST', body: JSON.stringify({ text }) }),
  deleteStoryComment: (commentId: string) => request(`/stories/comments/${encodeURIComponent(commentId)}`, { method: 'DELETE' }),
  repostStory: (id: string) => request(`/stories/${encodeURIComponent(id)}/repost`, { method: 'POST' }),
  // Árvore da Mocidade
  getTree: () => request('/tree', withDevice()),
  getTreeProfile: (userId: string) => request(`/tree/user/${encodeURIComponent(userId)}`),
  treePeople: (q: string) => request(`/tree/people?q=${encodeURIComponent(q)}`),
  treeOrigin: (type: string, userId?: string) => request('/tree/origin', withDevice({ method: 'POST', body: JSON.stringify({ type, userId }) })),
  treeAnswer: (id: string, yes: boolean) => request(`/tree/requests/${encodeURIComponent(id)}`, { method: 'POST', body: JSON.stringify({ yes }) }),
  getChurchTree: () => request('/tree/church'),
  // Medição de uso: o que esta pessoa já viu no feed (últimos 30 dias) e a tela de atividade da liderança
  getMyFeedViews: () => request('/activity/views'),
  getChurchActivity: () => request('/activity/church'),
  treeRemove: (id: string) => request(`/tree/links/${encodeURIComponent(id)}/remove`, { method: 'POST' }),
  treeRelease: (id: string) => request(`/tree/links/${encodeURIComponent(id)}/release`, { method: 'POST' }),
  getFlame: () => request('/flame'),
  flameVerse: () => request('/flame/verse', { method: 'POST' }),
  getVerseCard: () => request('/flame/verse'),
  getFlameCandidates: () => request('/flame/candidates'),
  getFlameRanking: () => request('/flame/ranking'),
  getFlameProfile: (userId: string) => request(`/flame/user/${userId}`),
  flameRemove: (id: string, userId: string) => request(`/flame/${id}/remove`, { method: 'POST', body: JSON.stringify({ userId }) }),
  flameInvite: (userId: string) => request('/flame/invite', { method: 'POST', body: JSON.stringify({ userId }) }),
  flameAction: (id: string, action: 'accept' | 'decline' | 'cancel' | 'end' | 'relight' | 'nudge') => request(`/flame/${id}/${action}`, { method: 'POST' }),
  // Notificações no celular
  getPushPublicKey: () => request('/push/public-key'),
  subscribePush: (subscription: PushSubscriptionJSON) => request('/push/subscribe', { method: 'POST', body: JSON.stringify({ subscription }) }),
  unsubscribePush: (endpoint: string) => request('/push/unsubscribe', { method: 'POST', body: JSON.stringify({ endpoint }) }),
  testPush: () => request('/push/test', { method: 'POST' }),
  // "Precisa conversar?"
  getCounselors: () => request('/counsel/counselors'),
  askCounsel: (data: { counselorId: string; content: string }) => request('/counsel', { method: 'POST', body: JSON.stringify(data) }),
  getCounselManage: () => request('/counsel/manage'),
  setCounselor: (userId: string, counselor: boolean) => request(`/counsel/counselors/${userId}`, { method: 'PUT', body: JSON.stringify({ counselor }) }),
  getCounselReport: (quarter?: string) => request(`/counsel/report${quarter ? `?quarter=${encodeURIComponent(quarter)}` : ''}`),
  // Só o líder: zera o campeonato (escrevendo ZERAR)
  resetPoints: (confirm: string, flame = false) => request('/points/reset', { method: 'POST', body: JSON.stringify({ confirm, flame }) }),
  answerDailyQuestion: (option: number) => request('/engage/daily-question/answer', { method: 'POST', body: JSON.stringify({ option }) }),
  getScheduledQuestions: () => request('/engage/daily-question/scheduled'),
  scheduleDailyQuestion: (data: { day: string; question: string; options: string[]; answerIndex?: number | null }) =>
    request('/engage/daily-question', { method: 'POST', body: JSON.stringify(data) }),
  deleteDailyQuestion: (id: string) => request(`/engage/daily-question/${id}`, { method: 'DELETE' }),
  // Desafio do dia (6h às 21h)
  getChallenge: () => request('/engage/challenge'),
  startChallenge: () => request('/engage/challenge/start', { method: 'POST' }),
  completeChallenge: (note?: string, tried?: boolean) => request('/engage/challenge/complete', { method: 'POST', body: JSON.stringify({ note, tried: tried || undefined }) }),
  getScheduledChallenges: () => request('/engage/challenge/scheduled'),
  scheduleChallenge: (data: { day: string; kind: string; title: string; text?: string; minutes?: number | null }) =>
    request('/engage/challenge', { method: 'POST', body: JSON.stringify(data) }),
  deleteChallenge: (id: string) => request(`/engage/challenge/${id}`, { method: 'DELETE' }),
  getLiveCode: () => request('/engage/live'),
  createLiveCode: (data: { code: string; title?: string; link?: string; hours: number }) =>
    request('/engage/live', { method: 'POST', body: JSON.stringify(data) }),
  claimLiveCode: (code: string) => request('/engage/live/claim', { method: 'POST', body: JSON.stringify({ code }) }),
  endLiveCode: (id: string) => request(`/engage/live/${id}/end`, { method: 'POST' }),
  getRollCalls: () => request('/panel/attendance'),
  // Presença por QR: a tela da secretaria pede o código do momento; o jovem marca a presença
  getAttendanceQr: (id: string) => request(`/panel/attendance/${id}/qr`),
  checkIn: (data: { rollCallId: string; token?: string; ticket?: string }) =>
    request('/attendance/checkin', { method: 'POST', body: JSON.stringify(data) }),
  getCheckInTicket: (data: { rollCallId: string; token: string }) =>
    request('/attendance/ticket', { method: 'POST', body: JSON.stringify(data) }),
  // QR fixo da porta: só vale com o celular perto do local da igreja
  getDoorInfo: (id: string, key: string) => request(`/attendance/door/${encodeURIComponent(id)}?k=${encodeURIComponent(key)}`),
  getDoorTicket: (data: { congregationId: string; key: string; latitude: number; longitude: number; accuracy: number }) =>
    request('/attendance/door', { method: 'POST', body: JSON.stringify(data) }),
  getDoorQrs: () => request('/panel/door'),
  saveDoorLocation: (id: string, data: { latitude: number; longitude: number; accuracy: number }) =>
    request(`/panel/door/${id}/location`, { method: 'PUT', body: JSON.stringify(data) }),
  saveDoorAddress: (id: string, address: string) =>
    request(`/panel/door/${id}/address`, { method: 'PUT', body: JSON.stringify({ address }) }),
  saveRollCall: (data: any, id?: string) =>
    request(id ? `/panel/attendance/${id}` : '/panel/attendance', { method: id ? 'PUT' : 'POST', body: JSON.stringify(data) }),
  deleteRollCall: (id: string) => request(`/panel/attendance/${id}`, { method: 'DELETE' }),
  getSongs: () => request('/panel/songs'),
  saveSong: (data: any, id?: string) =>
    request(id ? `/panel/songs/${id}` : '/panel/songs', { method: id ? 'PUT' : 'POST', body: JSON.stringify(data) }),
  deleteSong: (id: string) => request(`/panel/songs/${id}`, { method: 'DELETE' }),

  // Link de convite da comunidade
  getChurchInvite: (churchId: string) => request(`/churches/${churchId}/invite`),
  regenerateChurchInvite: (churchId: string) => request(`/churches/${churchId}/invite`, { method: 'POST' }),
  getInvite: (code: string) => request(`/invites/${encodeURIComponent(code)}`),
  registerByInvite: (code: string, data: any) =>
    request(`/invites/${encodeURIComponent(code)}/register`, withDevice({ method: 'POST', body: JSON.stringify(data) })),

  // Vídeos (links do YouTube), aprovados pelo líder
  getVideos: () => request(`/videos`),
  createVideo: (data: { url?: string; title: string; category: string; description?: string; pin?: boolean; upload?: { key: string; thumbnailKey?: string | null; portrait?: boolean }; tags?: string[] }) =>
    request(`/videos`, { method: 'POST', body: JSON.stringify(data) }),
  reviewVideo: (id: string, status: 'approved' | 'rejected', reason?: string) =>
    request(`/videos/${id}`, { method: 'PATCH', body: JSON.stringify({ status, reason }) }),
  deleteVideo: (id: string) => request(`/videos/${id}`, { method: 'DELETE' }),
  getVideoRights: () => request(`/videos/rights`),
  // Vídeo do celular: links assinados para enviar o arquivo e a capa direto ao Spaces
  requestVideoUpload: (data: { contentType: string; size: number; thumbnail: boolean }) =>
    request('/videos/upload', { method: 'POST', body: JSON.stringify(data) }),
  // Rádio Fourux
  getRadio: () => request(`/radio`),
  getMyRadioRequests: () => request(`/radio/mine`),
  sendRadioRequest: (data: { kind: 'oracao' | 'louvor'; text: string; dedication?: string; anonymous?: boolean }) =>
    request(`/radio/requests`, { method: 'POST', body: JSON.stringify(data) }),
  getRadioRequests: (status?: 'new' | 'read') => request(`/radio/requests${status ? `?status=${status}` : ''}`),
  markRadioRequest: (id: string, status: 'new' | 'read') =>
    request(`/radio/requests/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify({ status }) }),
  setRadioConfig: (data: { streamUrl: string; name?: string }) => request(`/radio/config`, { method: 'PUT', body: JSON.stringify(data) }),
  pinVideo: (id: string, pinned: boolean) => request(`/videos/${encodeURIComponent(id)}/pin`, { method: pinned ? 'POST' : 'DELETE' }),
  getVideoPosters: () => request(`/videos/posters`),
  setVideoPoster: (userId: string, allowed: boolean) =>
    request(`/videos/posters/${encodeURIComponent(userId)}`, { method: 'PUT', body: JSON.stringify({ allowed }) }),
  // Reações e comentários nos vídeos (cada comunidade vê só os seus)
  reactToVideo: (id: string, type: string) => request(`/videos/${encodeURIComponent(id)}/react`, { method: 'POST', body: JSON.stringify({ type }) }),
  unreactVideo: (id: string, type: string) => request(`/videos/${encodeURIComponent(id)}/react`, { method: 'DELETE', body: JSON.stringify({ type }) }),
  commentVideo: (id: string, content: string) => request(`/videos/${encodeURIComponent(id)}/comments`, { method: 'POST', body: JSON.stringify({ content }) }),
  deleteVideoComment: (id: string, commentId: string) => request(`/videos/${encodeURIComponent(id)}/comments/${encodeURIComponent(commentId)}`, { method: 'DELETE' }),

  // Denúncias
  createReport: (data: { targetType: 'conversation' | 'community_chat' | 'post' | 'prayer_request' | 'video' | 'profile'; targetId: string; reason?: string; details?: string }) =>
    request('/reports', { method: 'POST', body: JSON.stringify(data) }),

  getReports: (churchId: string, status?: string) =>
    request(`/reports?churchId=${encodeURIComponent(churchId)}${status ? `&status=${status}` : ''}`),

  getReport: (reportId: string) =>
    request(`/reports/${reportId}`),

  updateReport: (reportId: string, data: { status: string; resolution?: string }) =>
    request(`/reports/${reportId}`, { method: 'PATCH', body: JSON.stringify(data) }),

  // Moderação e autorizações no painel do líder
  setMemberRole: (churchId: string, memberId: string, role: 'leader' | 'member') =>
    request(`/churches/${churchId}/members/${memberId}/role`, { method: 'POST', body: JSON.stringify({ role }) }),

  // Conversas privadas da comunidade, para os líderes (só leitura)
  getChurchConversations: (churchId: string) => request(`/conversations/church/${churchId}`),
  getChurchConversation: (churchId: string, conversationId: string) => request(`/conversations/church/${churchId}/${conversationId}`),

  moderateMember: (churchId: string, memberId: string, data: { action: 'suspend' | 'block' | 'reactivate'; days?: number; reason?: string; reportId?: string }) =>
    request(`/churches/${churchId}/members/${memberId}/moderation`, { method: 'POST', body: JSON.stringify(data) }),

  authorizeMinor: (churchId: string, memberId: string, proof?: File | null) => {
    if (proof) {
      const formData = new FormData();
      formData.append('image', proof);
      return request(`/churches/${churchId}/members/${memberId}/authorize`, {
        method: 'POST',
        headers: getHeadersWithoutContentType(),
        body: formData
      });
    }
    return request(`/churches/${churchId}/members/${memberId}/authorize`, { method: 'POST' });
  },

  addGuardian: (churchId: string, memberId: string, data: any) =>
    request(`/churches/${churchId}/members/${memberId}/guardians`, { method: 'POST', body: JSON.stringify(data) }),

  search: (q: string) =>
    request(`/search?q=${encodeURIComponent(q)}`),
};

// O feed avisa o que apareceu na tela. Vai direto (sem o aviso de "ação feita", que faria o placar
// conferir pontos a cada envio) e com keepalive, para não se perder quando a pessoa fecha a Fourux.
export const sendFeedViews = (items: { kind: string; id: string }[]): Promise<boolean> =>
  fetch(`${BASE_URL}/activity/views`, { method: 'POST', headers: getHeaders(), body: JSON.stringify({ items }), keepalive: true })
    // false: vale a pena tentar de novo (sem rede, muitos pedidos, servidor a reiniciar)
    .then(res => res.ok || (res.status !== 429 && res.status < 500), () => false);

