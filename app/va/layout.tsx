
import { requireRole } from '@/lib/portal-access';
import type { ReactNode } from 'react';

export default async function VALayout({
  children,
}: {
  children: ReactNode;
}) {
  await requireRole('va');

  return children;
}
