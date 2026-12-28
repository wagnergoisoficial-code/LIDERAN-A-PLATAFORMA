'use client';

import dynamic from 'next/dynamic';

// As páginas (web/src) navegam com o React Router e usam o navegador (UIkit, localStorage):
// correm só no cliente, como antes com o Vite. A rota do Next apenas as entrega.
// O idioma fica pronto antes delas: as frases das páginas já nascem em português ou em inglês.
const Spa = dynamic(async () => {
  const { prepareLanguage } = await import('../web/src/lib/i18n');
  await prepareLanguage();
  return import('../web/src/Root');
}, { ssr: false });

export default Spa;
