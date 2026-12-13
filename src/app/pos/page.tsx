import type { Metadata } from 'next';
import { toNextMetadata, toNextViewport } from 'fimo-next/seo';
import { getFimoSeo } from 'fimo/seo/server';

import { PosConsole } from '@/components/pos/pos-console';

export const generateMetadata = (): Metadata => ({
  ...toNextMetadata(getFimoSeo({ pathname: '/pos' })),
  title: 'Floor POS · GameZone',
  robots: { index: false, follow: false },
});
export const generateViewport = () => toNextViewport(getFimoSeo({ pathname: '/pos' }));

export default function PosPage() {
  return <PosConsole />;
}