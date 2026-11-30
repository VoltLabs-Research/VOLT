// What a page says about itself in the meta.ts beside it: readable-react's PageMeta in VOLT's shape.

export enum DashboardNavigationSection {
    Main = 'main',
    Secondary = 'secondary',
    Settings = 'settings'
};

export enum DashboardNavigationIconKey {
    AI = 'ai',
    Dashboard = 'dashboard',
    MyTeam = 'my-team',
    Notebooks = 'notebooks',
    ManageRoles = 'manage-roles',
    Whiteboards = 'whiteboards',

    SettingsGeneral = 'settings-general',
    SettingsAuthentication = 'settings-authentication',
    SettingsIntegrations = 'settings-integrations',
    SettingsSessions = 'settings-sessions',
    SecretKeys = 'secret-keys'
};

export enum RoutePermissionMode {
    Any = 'any',
    All = 'all'
};

// What shows while a page outside the dashboard loads; a dashboard page has the dashboard's own.
export enum PagePending {
    // A centered column with a title and fields: sign-in, connect, onboarding, invitations.
    Form = 'form'
};

export interface PageNavigation {
    section: DashboardNavigationSection;
    label: string;
    // Its place in the section.
    order: number;
    icon?: DashboardNavigationIconKey;
    // Shown on the entry, which stays disabled, to a user without the page's permissions.
    disabledReason?: string;
};

declare module '@pollium/readable-react/pages/meta' {
    interface PageMeta {
        title?: string;
        nav?: PageNavigation;
        // The team permissions the page needs; any of them unless permissionMode is All.
        permissions?: string[];
        permissionMode?: RoutePermissionMode;
        // What the page needs is on a machine: clusters that reach their server. A backend running
        // in this browser's tab has none, so the page is not offered there.
        requiresMachine?: boolean;
        // Only a deployment with several users offers it.
        multiTenantOnly?: boolean;
        // A public page that still opens the signed-in user's workspace (teams, live updates).
        workspace?: boolean;
        pending?: PagePending;
    }
}
