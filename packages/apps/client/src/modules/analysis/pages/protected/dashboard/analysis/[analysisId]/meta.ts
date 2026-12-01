import { TeamArea } from '@volt/contracts/modules/team/access';
import { readAccess } from '@/modules/team/utils/team/team-access';
import type { PageMeta } from '@pollium/readable-react/pages/meta';

export const meta: PageMeta = {
    title: 'Analysis Report',
    access: [readAccess(TeamArea.Analysis), readAccess(TeamArea.Plugin)]
};
