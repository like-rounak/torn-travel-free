import type { Metadata } from 'next';
import { Inter, JetBrains_Mono } from 'next/font/google';
import './globals.css';

const inter = Inter({ subsets: ['latin'], variable: '--font-inter' });
const jetbrains = JetBrains_Mono({ subsets: ['latin'], variable: '--font-mono' });

export const metadata: Metadata = {
  title: 'torn.travel — route planner',
  description: 'Minimal stock-aware Torn City travel planner with mixed-bag optimization and live flight integration.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`dark ${inter.variable} ${jetbrains.variable}`}>
      <body className="font-[family-name:var(--font-inter)] antialiased selection:bg-white/15 selection:text-white">
        {children}
      </body>
    </html>
  );
}
