import { PagePending } from '@/app/page-meta';
import type { PageMeta } from '@pollium/readable-react/pages/meta';

export const meta: PageMeta = {
    title: 'Cluster Setup',
    requiresMachine: true,
    pending: PagePending.Form
};
