import type { Metadata } from 'next';
import './globals.css';
import './edmo-polish.css';
import { MotionShell } from '@/components/motion-shell';

export const metadata: Metadata = {
  title: 'EDMO University OS',
  description:
    'Agentic operations workspace for university marketing, admissions and enrollment teams.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body><MotionShell>{children}</MotionShell></body>
    </html>
  );
}
