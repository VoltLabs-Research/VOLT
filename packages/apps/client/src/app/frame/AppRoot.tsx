import { CornerWindowControls } from '@/shared/ui/components/WindowControls';
import { useThemeInitialization } from '@/shared/ui/hooks/use-theme';
import type { ReactNode } from 'react';

interface AppRootProps {
    children: ReactNode;
};

/**
 * Around the router and the boot screen alike: the saved theme and the desktop window's controls.
 */
const AppRoot = ({ children }: AppRootProps) => {
    useThemeInitialization();

    return (
        <>
            {children}
            <CornerWindowControls />
        </>
    );
};

export default AppRoot;
