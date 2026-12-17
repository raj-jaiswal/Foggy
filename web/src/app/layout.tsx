import type { Metadata, Viewport } from 'next';
import {
  Bricolage_Grotesque,
  IBM_Plex_Mono,
  Instrument_Sans,
  Newsreader,
} from 'next/font/google';
import type { ReactNode } from 'react';
import './globals.css';

const newsreader = Newsreader({
  subsets: ['latin'],
  weight: ['500', '600'],
  variable: '--font-newsreader',
  display: 'swap',
});

const bricolage = Bricolage_Grotesque({
  subsets: ['latin'],
  weight: ['600', '700'],
  variable: '--font-bricolage',
  display: 'swap',
});

const instrument = Instrument_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-instrument',
  display: 'swap',
});

const ibmPlexMono = IBM_Plex_Mono({
  subsets: ['latin'],
  weight: ['500'],
  variable: '--font-ibm-plex-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Foggy',
  description: 'A winter fog companion for one morning.',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#F7F5F0',
};

/** Render the root HTML shell with self-hosted fonts and responsive dispatch container. */
export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="en"
      className={`${newsreader.variable} ${bricolage.variable} ${instrument.variable} ${ibmPlexMono.variable}`}
    >
      <body className="bg-bg text-text antialiased">
        <div className="mx-auto min-h-dvh w-full max-w-[1040px] px-4 pb-12 md:px-8">
          {children}
        </div>
      </body>
    </html>
  );
}
