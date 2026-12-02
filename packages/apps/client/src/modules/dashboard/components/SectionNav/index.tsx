import NavItem from '@/shared/ui/components/NavItem';
import SidebarPanel, { SidebarPanelTitle } from '@/shared/ui/components/SidebarPanel';
import NavItemTooltip from '@/shared/ui/components/NavItem/NavItemTooltip';
import { ArrowLeft } from 'lucide-react';
import type { SidebarPanelName } from '@/shared/ui/components/SidebarPanel';
import type { LucideIcon } from 'lucide-react';

export interface SectionNavLink {
    label: string;
    icon?: LucideIcon;
    to: string;
    isActive: boolean;
    // Shown instead of the label's tooltip, and the row is disabled.
    disabledReason?: string;
}

interface SectionNavProps {
    name: SidebarPanelName;
    title: string;
    // The title always labels the nav for assistive tech; this only toggles the visible caption.
    showTitle?: boolean;
    backLabel?: string;
    backTo: string;
    links: SectionNavLink[];
    active: boolean;
    collapsed: boolean;
}

// A section with pages of its own takes over the sidebar, under a way back to where it opened
// from: one sidebar, never a second column.
const SectionNav = ({ name, title, showTitle = true, backLabel = 'Go back', backTo, links, active, collapsed }: SectionNavProps) => (
    <SidebarPanel name={name} label={`${title} navigation`} active={active}>
        <NavItemTooltip tooltip={backLabel} isDisabled={!collapsed}>
            <NavItem label={backLabel} icon={ArrowLeft} to={backTo} collapsed={collapsed} />
        </NavItemTooltip>

        {showTitle && !collapsed && <SidebarPanelTitle>{title}</SidebarPanelTitle>}

        {links.map((link) => (
            <NavItemTooltip
                key={link.label}
                tooltip={link.disabledReason ?? link.label}
                isDisabled={!collapsed && !link.disabledReason}
            >
                <NavItem
                    label={link.label}
                    icon={link.icon}
                    to={link.to}
                    isActive={link.isActive}
                    isDisabled={Boolean(link.disabledReason)}
                    collapsed={collapsed}
                />
            </NavItemTooltip>
        ))}
    </SidebarPanel>
);

export default SectionNav;
