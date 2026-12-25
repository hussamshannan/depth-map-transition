import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { DepthLink, Stage } from '@/components/stage';
import './globals.css';

export const metadata: Metadata = { title: 'depth-map-transition with Next.js' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <Stage>
          <nav><DepthLink href="/">Home</DepthLink><DepthLink href="/about">About</DepthLink></nav>
          <main>{children}</main>
        </Stage>
      </body>
    </html>
  );
}
