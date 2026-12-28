import {requireRole} from '@/lib/portal-access';
export default async function Layout({children}:{children:React.ReactNode}){await requireRole('client');return children;}
