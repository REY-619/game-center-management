import type { Metadata } from 'next';
import { toNextMetadata, toNextViewport } from 'fimo-next/seo';
import { getFimoSeo } from 'fimo/seo/server';

import { AdminConsole } from '@/components/admin/admin-console';

export const generateMetadata = (): Metadata => ({
  ...toNextMetadata(getFimoSeo({ pathname: '/admin' })),
  title: 'Owner Command Center · GameZone',
  robots: { index: false, follow: false },
});
export const generateViewport = () => toNextViewport(getFimoSeo({ pathname: '/admin' }));

export default function AdminPage() {
  return <AdminConsole />;
}
