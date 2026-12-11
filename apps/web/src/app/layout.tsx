import { CookieNotice } from '@/components/site/cookie-notice';
import type { Metadata, Viewport } from 'next';
import { DM_Sans, Parkinsans } from 'next/font/google';
import type { ReactNode } from 'react';
import { SITE_DESCRIPTION, SITE_NAME, SITE_TAGLINE } from '@/lib/site';
import './globals.css';

// Figma "Typography": DM Sans for text, UI and numbers; Parkinsans for display headlines.
const dmSans = DM_Sans({
  subsets: ['latin', 'latin-ext'],
  variable: '--font-dm-sans',
  display: 'swap',
});
const parkinsans = Parkinsans({
  subsets: ['latin', 'latin-ext'],
  variable: '--font-parkinsans',
  display: 'swap',
});

// Resolved per request so absolute URLs (canonical, Open Graph) use the deployed APP_URL.
export function generateMetadata(): Metadata {
  return {
    metadataBase: new URL(process.env.APP_URL ?? 'http://localhost:3000'),
    title: { default: `${SITE_NAME} — ${SITE_TAGLINE}`, template: `%s — ${SITE_NAME}` },
    description: SITE_DESCRIPTION,
    applicationName: SITE_NAME,
    openGraph: {
      type: 'website',
      siteName: SITE_NAME,
      locale: 'sl_SI',
      title: `${SITE_NAME} — ${SITE_TAGLINE}`,
      description: SITE_DESCRIPTION,
    },
    formatDetection: { telephone: false },
    icons: {
      icon: [
        { url: '/favicon.ico', sizes: '48x48' },
        { url: '/favicon.svg', type: 'image/svg+xml' },
      ],
      apple: '/apple-touch-icon.png',
    },
  };
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#FFFFFF',
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="sl" className={`${dmSans.variable} ${parkinsans.variable}`}>
      <body className="min-h-dvh font-sans">
        {children}
        <CookieNotice />
      </body>
    </html>
  );
}
