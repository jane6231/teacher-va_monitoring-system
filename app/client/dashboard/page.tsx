import {requireRole} from '@/lib/portal-access';
import Workspace from '@/components/portal/workspace';
export default async function Page(){const user=await requireRole('client');return <Workspace uid={user.id} owner={false}/>;}
