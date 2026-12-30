import {requireRole} from '@/lib/portal-access';
export default async function Layout({children}:{children:React.ReactNode}){await requireRole('va');return children;}
