import { Tooltip } from '@heroui/react';
import type { ReactNode } from 'react';

interface NavItemTooltipProps {
    tooltip: string;
    isDisabled: boolean;
    children: ReactNode;
}

// The trigger is presentational: the nav item inside is what takes focus and the click.
const NavItemTooltip = ({ tooltip, isDisabled, children }: NavItemTooltipProps) => (
    <Tooltip isDisabled={isDisabled}>
        <Tooltip.Trigger className='w-full' role='presentation' tabIndex={-1}>
            {children}
        </Tooltip.Trigger>
        <Tooltip.Content placement='right'>{tooltip}</Tooltip.Content>
    </Tooltip>
);

export default NavItemTooltip;
