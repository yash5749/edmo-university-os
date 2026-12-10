import type { Metadata } from 'next';
import './globals.css';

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
      <body>{children}</body>
    </html>
  );
}
