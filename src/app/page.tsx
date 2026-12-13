import { toNextMetadata, toNextViewport } from 'fimo-next/seo';
import { getFimoSeo } from 'fimo/seo/server';

import { Storefront } from '@/components/storefront';

export const generateMetadata = () => toNextMetadata(getFimoSeo({ pathname: '/' }));
export const generateViewport = () => toNextViewport(getFimoSeo({ pathname: '/' }));

export default function HomePage() {
  return <Storefront />;
}