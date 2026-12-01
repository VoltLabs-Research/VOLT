import { Theme, resolveEffectiveTheme, setThemePreference } from '@/shared/ui/hooks/use-theme';
import type { ClientToolHandler, ClientToolResult } from '@/modules/ai/contracts/tools';
import type { SetThemeInput } from '@volt/contracts/modules/ai/ai-tools';

const setTheme: ClientToolHandler<SetThemeInput> = {
    name: 'set_theme',

    run(input): ClientToolResult {
        const preference = input.theme as Theme;

        setThemePreference(preference);
        const effective = resolveEffectiveTheme(preference);

        return {
            ok: true,
            summary: preference === Theme.System
                ? `Theme set to system (currently ${effective}).`
                : `Theme set to ${effective}.`,
            data: {
                preference,
                effective
            }
        };
    }
};

export default setTheme;
