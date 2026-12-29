// Arquivos grandes (vídeos do celular) no DigitalOcean Spaces, compatível com S3.
// O navegador envia direto para o Spaces com um link assinado: o vídeo não passa pelo servidor.
// Liga quando SPACES_KEY e SPACES_SECRET existem nas variáveis do app.
const {
  S3Client, HeadBucketCommand, CreateBucketCommand, PutBucketCorsCommand,
  PutObjectCommand, PutObjectAclCommand, HeadObjectCommand, DeleteObjectCommand,
} = require('@aws-sdk/client-s3');
const { getSignedUrl } = require('@aws-sdk/s3-request-presigner');

const settings = () => ({
  key: process.env.SPACES_KEY || '',
  secret: process.env.SPACES_SECRET || '',
  bucket: process.env.SPACES_BUCKET || 'fourux-videos',
  region: process.env.SPACES_REGION || 'nyc3',
});

const ORIGINS = ['https://fourux.com', 'https://www.fourux.com'];
const UPLOAD_SECONDS = 30 * 60;

const configured = () => {
  const s = settings();
  return !!(s.key && s.secret);
};

let client = null;
const s3 = () => {
  if (!client) {
    const s = settings();
    client = new S3Client({
      region: 'us-east-1', // o Spaces ignora; a região vem do endereço
      endpoint: `https://${s.region}.digitaloceanspaces.com`,
      credentials: { accessKeyId: s.key, secretAccessKey: s.secret },
      // Sem as somas de verificação novas do SDK: o navegador não as calcula no envio assinado
      requestChecksumCalculation: 'WHEN_REQUIRED',
      responseChecksumValidation: 'WHEN_REQUIRED',
    });
  }
  return client;
};

// Cria o bucket na primeira vez e deixa o site enviar direto para ele
let ready = null;
const ensureBucket = () => {
  if (!ready) {
    const { bucket } = settings();
    ready = (async () => {
      try {
        await s3().send(new HeadBucketCommand({ Bucket: bucket }));
      } catch (error) {
        if (error?.$metadata?.httpStatusCode !== 404 && error?.name !== 'NotFound') throw error;
        await s3().send(new CreateBucketCommand({ Bucket: bucket }));
      }
      await s3().send(new PutBucketCorsCommand({
        Bucket: bucket,
        CORSConfiguration: {
          CORSRules: [{ AllowedOrigins: ORIGINS, AllowedMethods: ['PUT', 'GET', 'HEAD'], AllowedHeaders: ['*'], MaxAgeSeconds: 3000 }],
        },
      }));
    })().catch((error) => {
      ready = null; // tenta de novo no próximo envio
      throw error;
    });
  }
  return ready;
};

const publicUrl = (key) => {
  const { bucket, region } = settings();
  return `https://${bucket}.${region}.digitaloceanspaces.com/${key}`;
};

/** Link assinado para o navegador enviar um arquivo (público para leitura). */
const uploadUrl = async (key, contentType) => {
  await ensureBucket();
  const command = new PutObjectCommand({ Bucket: settings().bucket, Key: key, ContentType: contentType, ACL: 'public-read' });
  return getSignedUrl(s3(), command, { expiresIn: UPLOAD_SECONDS });
};

/** Tamanho e tipo do arquivo enviado (null se não existe). */
const head = async (key) => {
  try {
    const res = await s3().send(new HeadObjectCommand({ Bucket: settings().bucket, Key: key }));
    return { size: Number(res.ContentLength || 0), type: res.ContentType || '' };
  } catch (error) {
    if (error?.$metadata?.httpStatusCode === 404 || error?.name === 'NotFound') return null;
    throw error;
  }
};

/** Deixa o arquivo aberto para quem assiste (o Spaces ignora a permissão pedida no link assinado). */
const makePublic = async (key) => {
  await s3().send(new PutObjectAclCommand({ Bucket: settings().bucket, Key: key, ACL: 'public-read' }));
};

/** Guarda um arquivo que o servidor já tem em memória, público para leitura. */
const put = async (key, body, contentType) => {
  await ensureBucket();
  await s3().send(new PutObjectCommand({
    Bucket: settings().bucket, Key: key, Body: body, ContentType: contentType, ACL: 'public-read',
    CacheControl: 'public, max-age=31536000, immutable',
  }));
};

const remove = async (key) => {
  if (!key || !configured()) return;
  try {
    await s3().send(new DeleteObjectCommand({ Bucket: settings().bucket, Key: key }));
  } catch (error) {
    console.error('Não foi possível apagar o arquivo do Spaces:', error.message);
  }
};

module.exports = { configured, ensureBucket, uploadUrl, head, put, makePublic, remove, publicUrl, ORIGINS };
