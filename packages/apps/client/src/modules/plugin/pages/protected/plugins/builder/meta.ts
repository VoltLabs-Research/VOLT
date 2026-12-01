import { TeamArea } from '@volt/contracts/modules/team/access';
import { writeAccess } from '@/modules/team/utils/team/team-access';
import type { PageMeta } from '@pollium/readable-react/pages/meta';

export const meta: PageMeta = {
    title: 'Plugin Builder',
    access: [writeAccess(TeamArea.Plugin)]
};
