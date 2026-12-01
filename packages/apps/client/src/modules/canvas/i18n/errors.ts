import { analysisCopy } from '@/modules/analysis/i18n/errors';
import { pluginCopy } from '@/modules/plugin/i18n/errors';
import { trajectoryModuleCopy } from '@/modules/trajectory/i18n/errors';

// The canvas has no error table of its own: it reads a trajectory, its analyses and their plugins'
// outputs, so a refusal it shows comes from one of those tables.
export const canvasCopy = trajectoryModuleCopy.with(analysisCopy, pluginCopy);
