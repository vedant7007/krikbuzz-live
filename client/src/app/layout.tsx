import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import './globals.css';
import { Boot } from '@/components/Boot';
import { SiteFooter } from '@/components/SiteFooter';
import { SiteHeader } from '@/components/SiteHeader';

const mona = localFont({
  src: '../fonts/MonaSans.woff2', weight: '200 900', variable: '--font', display: 'swap',
  declarations: [{ prop: 'font-stretch', value: '75% 125%' }],
});

export const metadata: Metadata = {
  metadataBase: new URL('https://krikbuzz-live-033c.onrender.com'),
  title: { default: 'Krikbuzz Live: watch every ball land', template: '%s | Krikbuzz Live' },
  description: 'A live T20 played out ball by ball on a 3D ground, with instant scores, over predictions, fan chat and answers straight from the match data.',
  manifest: '/manifest.webmanifest',
  icons: { icon: '/icon.svg', apple: '/icon-192.png' },
  openGraph: { title: 'Krikbuzz Live', description: 'A live T20 on a 3D ground. Every ball, as it happens.', type: 'website', images: ['/og.png'] },
};
export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#0b3b2d' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-IN" className={mona.variable}>
      <body>
        <a className="skip" href="#main">Skip to the match</a>
        <Boot />
        <SiteHeader />
        <main id="main">{children}</main>
        <SiteFooter />
      </body>
    </html>
  );
}
