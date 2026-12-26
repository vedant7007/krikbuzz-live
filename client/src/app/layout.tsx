import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import './globals.css';
import { Boot } from '@/components/Boot';
import { SiteFooter } from '@/components/SiteFooter';
import { SiteHeader } from '@/components/SiteHeader';

const anek = localFont({
  src: '../fonts/AnekLatin.woff2', weight: '100 800', variable: '--font', display: 'swap',
  declarations: [{ prop: 'font-stretch', value: '75% 125%' }],
});
const shrikhand = localFont({ src: '../fonts/Shrikhand.woff2', weight: '400', variable: '--shout', display: 'swap' });

export const metadata: Metadata = {
  metadataBase: new URL('https://krikbuzz-live-033c.onrender.com'),
  title: { default: 'Krikbuzz Live: the cricket match that never stops', template: '%s | Krikbuzz Live' },
  description: 'A made-up T20 match played ball by ball on a 3D ground, all day and night. Watch it, guess how many runs come next, and chat with other fans. Free.',
  manifest: '/manifest.webmanifest',
  icons: { icon: '/icon.svg', apple: '/icon-192.png' },
  openGraph: { title: 'Krikbuzz Live', description: 'The cricket match that never stops. Watch every ball in 3D and guess what happens next.', type: 'website', images: ['/og.png'] },
};
export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#ffc72c' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-IN" className={`${anek.variable} ${shrikhand.variable}`}>
      <body>
        <a className="skip" href="#main">Skip to the page</a>
        <Boot />
        <SiteHeader />
        <main id="main">{children}</main>
        <SiteFooter />
      </body>
    </html>
  );
}
