import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'CloudApp Studio — Aplicaciones Aisladas en la Nube',
  description: 'Portal web a medida para ejecutar aplicaciones Windows y Linux aisladas sobre Proxmox VE.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
