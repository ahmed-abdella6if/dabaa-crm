import type { Metadata, Viewport } from 'next';
import { Alexandria } from 'next/font/google';
import { SITE } from '@/lib/text';
import './globals.css';

const font = Alexandria({ subsets: ['arabic', 'latin'], variable: '--font', display: 'swap' });
export const metadata: Metadata = { metadataBase: new URL(SITE), title: 'Aldab3 Marketing Agency', description: 'متابعة الإعلانات',
  openGraph: { title: 'Aldab3 Marketing Agency', description: 'متابعة الإعلانات', siteName: 'Aldab3 Marketing Agency', locale: 'ar_EG', type: 'website' }, twitter: { card: 'summary_large_image' }, robots: { index: false, follow: false } };
export const viewport: Viewport = { themeColor: '#351A12', width: 'device-width', initialScale: 1 };

export default function Root({ children }: { children: React.ReactNode }) {
  return <html lang="ar" dir="rtl" className={font.variable}><body>{children}</body></html>;
}
