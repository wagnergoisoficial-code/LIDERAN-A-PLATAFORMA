import type { Metadata, Viewport } from 'next';
import '../web/src/index.css';

export const metadata: Metadata = {
  title: 'Fourux',
  description: 'A rede social da juventude da igreja: feed, chat, Bíblia e agenda da comunidade.', // idioma-ok
  // Instalar na tela de início (no iPhone é o que permite as notificações)
  manifest: '/manifest.webmanifest',
  icons: {
    icon: [{ url: '/icons/favicon-32.png?v=2', sizes: '32x32', type: 'image/png' }, { url: '/icons/icon-192.png?v=2', sizes: '192x192', type: 'image/png' }],
    apple: [{ url: '/icons/apple-touch-icon.png?v=2', sizes: '180x180' }],
  },
  appleWebApp: { capable: true, title: 'Fourux', statusBarStyle: 'black-translucent' },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#1b1d22',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <body>{children}</body>
    </html>
  );
}
