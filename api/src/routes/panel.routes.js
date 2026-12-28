const express = require('express');
const service = require('../modules/panels/panel.service');
const checkin = require('../modules/congregations/checkin.service');
const visitors = require('../modules/congregations/visitor.service');
const door = require('../modules/congregations/door.service');
const authMiddleware = require('../shared/middlewares/auth.middleware');
const { documentUpload } = require('../shared/middlewares/document-upload.middleware');
const { uploadImageMiddleware } = require('../shared/middlewares/upload.middleware');
const { tr } = require('../shared/i18n');

// Painéis por cargo (liderança, secretaria, tesouraria, regência), sempre na comunidade ativa
const router = express.Router();
const handle = (fn) => async (req, res, next) => {
  try {
    await fn(req, res);
  } catch (error) {
    next(error);
  }
};
// Confirma o cargo antes de receber o arquivo
const onlySecretary = (req, res, next) => service.panelChurch(req.user, 'secretario').then(() => next(), next);
const onlyTreasurer = (req, res, next) => service.panelChurch(req.user, 'tesoureiro').then(() => next(), next);

router.use(authMiddleware);

router.put('/cargos/:memberId', handle(async (req, res) => {
  const member = await service.setCargo(req.user, req.params.memberId, req.body.cargo);
  res.json({ success: true, message: member.cargo ? tr('Cargo atribuído') : tr('Cargo retirado'), data: member });
}));

router.get('/finance', handle(async (req, res) => {
  res.json({ success: true, data: await service.listFinance(req.user, req.query) });
}));
router.post('/finance', handle(async (req, res) => {
  res.status(201).json({ success: true, message: tr('Lançamento registrado'), data: await service.createFinance(req.user, req.body) });
}));
router.delete('/finance/:id', handle(async (req, res) => {
  await service.removeFinance(req.user, req.params.id);
  res.json({ success: true, message: tr('Lançamento apagado') });
}));

router.get('/documents', handle(async (req, res) => {
  res.json({ success: true, data: await service.listDocuments(req.user) });
}));
router.post('/documents', onlySecretary, documentUpload(['file'], { fieldSize: 80 * 1024 }), handle(async (req, res) => {
  const document = await service.createDocument(req.user, req.body, req.documents[0]);
  res.status(201).json({ success: true, message: tr('Documento guardado'), data: document });
}));
router.get('/documents/:id/file', handle(async (req, res) => {
  const document = await service.documentFile(req.user, req.params.id);
  res.set({
    'Content-Type': document.mimeType,
    'Cache-Control': 'private, no-store', // idioma-ok
    'X-Content-Type-Options': 'nosniff',
  });
  res.send(Buffer.from(document.data));
}));
router.delete('/documents/:id', handle(async (req, res) => {
  await service.removeDocument(req.user, req.params.id);
  res.json({ success: true, message: tr('Documento apagado') });
}));

// Doações pela app: GET para todos os membros; configurar só a tesouraria e a liderança
router.get('/donations', handle(async (req, res) => {
  res.json({ success: true, data: await service.getDonations(req.user) });
}));
router.put('/donations', handle(async (req, res) => {
  res.json({ success: true, message: tr('Formas de doar guardadas'), data: await service.saveDonations(req.user, req.body) });
}));
// Imagem do QR Code de uma forma de doar: devolve o endereço para guardar na configuração
router.post('/donations/qr', onlyTreasurer, uploadImageMiddleware, handle(async (req, res) => {
  if (!req.uploadedImageUrl) return res.status(400).json({ success: false, message: tr('Envie a imagem do QR Code'), statusCode: 400 });
  res.status(201).json({ success: true, data: { url: req.uploadedImageUrl } });
}));

// QR fixo da porta de cada igreja e o local onde ele vale
router.get('/door', handle(async (req, res) => {
  res.json({ success: true, data: await door.list(req.user) });
}));
router.put('/door/:id/location', handle(async (req, res) => {
  res.json({ success: true, message: tr('Local da igreja salvo'), data: await door.saveLocation(req.user, req.params.id, req.body || {}) });
}));
router.put('/door/:id/address', handle(async (req, res) => {
  res.json({ success: true, message: tr('Endereço da igreja salvo'), data: await door.saveAddress(req.user, req.params.id, req.body || {}) });
}));

router.get('/attendance', handle(async (req, res) => {
  res.json({ success: true, data: await service.listRollCalls(req.user) });
}));
router.post('/attendance', handle(async (req, res) => {
  res.status(201).json({ success: true, message: tr('Chamada registrada'), data: await service.saveRollCall(req.user, req.body) });
}));
// Visitantes do culto: a secretaria (ou o auxiliar da igreja) confirma; quem convidou ganha pontos
router.get('/visitors', handle(async (req, res) => {
  res.json({ success: true, data: await visitors.list(req.user) });
}));
router.post('/visitors/:id/confirm', handle(async (req, res) => {
  const data = await visitors.confirm(req.user, req.params.id, req.body || {});
  res.json({ success: true, message: data.points ? tr('Visitante confirmado: +{0} pontos para quem convidou', data.points) : tr('Visitante confirmado'), data });
}));
router.post('/visitors/:id/reject', handle(async (req, res) => {
  res.json({ success: true, message: tr('Visitante recusado'), data: await visitors.reject(req.user, req.params.id) });
}));
router.post('/attendance/:id/visitors', handle(async (req, res) => {
  const data = await visitors.addManually(req.user, req.params.id, req.body || {});
  res.status(201).json({ success: true, message: data.points ? tr('Visitante adicionado: +{0} pontos para quem convidou', data.points) : tr('Visitante adicionado'), data });
}));

// QR da chamada: muda a cada 30 segundos (a tela da secretaria pede um novo antes de acabar)
router.get('/attendance/:id/qr', handle(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ success: true, data: await checkin.qrToken(req.user, req.params.id) });
}));
router.put('/attendance/:id', handle(async (req, res) => {
  res.json({ success: true, message: tr('Chamada atualizada'), data: await service.saveRollCall(req.user, req.body, req.params.id) });
}));
router.delete('/attendance/:id', handle(async (req, res) => {
  await service.removeRollCall(req.user, req.params.id);
  res.json({ success: true, message: tr('Chamada apagada') });
}));

router.get('/songs', handle(async (req, res) => {
  res.json({ success: true, data: await service.listSongs(req.user) });
}));
router.post('/songs', handle(async (req, res) => {
  res.status(201).json({ success: true, message: tr('Música adicionada'), data: await service.createSong(req.user, req.body) });
}));
router.put('/songs/:id', handle(async (req, res) => {
  res.json({ success: true, message: tr('Música atualizada'), data: await service.updateSong(req.user, req.params.id, req.body) });
}));
router.delete('/songs/:id', handle(async (req, res) => {
  await service.removeSong(req.user, req.params.id);
  res.json({ success: true, message: tr('Música apagada') });
}));

module.exports = router;
