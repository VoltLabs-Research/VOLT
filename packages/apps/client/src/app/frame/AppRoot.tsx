import queryClient from '@/shared/query/query-client';
import { CornerWindowControls } from '@/shared/ui/components/WindowControls';
import { useThemeInitialization } from '@/shared/ui/hooks/use-theme';
import { QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';

interface AppRootProps {
    children: ReactNode;
};

/**
 * Around the router and the boot screen alike: the saved theme, the desktop window's controls, and
 * the query client of the modules not yet on readable-react.
 */
const AppRoot = ({ children }: AppRootProps) => {
    useThemeInitialization();

    return (
        <QueryClientProvider client={queryClient}>
            {children}
            <CornerWindowControls />
        </QueryClientProvider>
    );
};

export default AppRoot;
