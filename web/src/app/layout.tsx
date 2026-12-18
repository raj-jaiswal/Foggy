import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import type { ReactNode } from 'react';
import './globals.css';

const unbounded = localFont({
  src: '../fonts/unbounded.woff2',
  weight: '500 800',
  variable: '--font-winter-display',
  display: 'swap',
});

const instrument = localFont({
  src: '../fonts/instrument-sans.woff2',
  weight: '400 700',
  variable: '--font-instrument',
  display: 'swap',
});

const ibmPlexMono = localFont({
  src: [
    { path: '../fonts/ibm-plex-mono-400.woff2', weight: '400', style: 'normal' },
    { path: '../fonts/ibm-plex-mono-500.woff2', weight: '500', style: 'normal' },
    { path: '../fonts/ibm-plex-mono-600.woff2', weight: '600', style: 'normal' },
  ],
  variable: '--font-ibm-plex-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Foggy',
  description: 'A friendly winter morning companion for fog, trains, and air quality.',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#B0DBF8',
};

/** Render the full-width root HTML shell with self-hosted winter fonts. */
export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="en"
      className={`${unbounded.variable} ${instrument.variable} ${ibmPlexMono.variable}`}
    >
      <body className="min-h-dvh w-full overflow-x-clip bg-bg text-text antialiased">
        <div className="min-h-dvh w-full pb-16">{children}</div>
      </body>
    </html>
  );
}
