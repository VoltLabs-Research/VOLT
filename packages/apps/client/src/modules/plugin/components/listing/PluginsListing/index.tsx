import { Button, Chip } from '@heroui/react';
import { Ban, Check, Copy, Download, FilePen, Pencil, Upload } from 'lucide-react';
import { syncPluginEntityCaches } from '@/modules/plugin/hooks/plugin/catalog-query';
import { pluginCopy } from '@/modules/plugin/i18n/errors';
import useExportPlugin from './use-export-plugin';
import { useSelectedTeam } from '@/modules/team/hooks/team/use-selected-team';
import useTeamAccess from '@/modules/team/hooks/team/use-team-access';
import { PluginStatus } from '@volt/contracts/modules/plugin/enums';
import { SOCKET_PLUGIN_EVENTS } from '@/modules/socket/events/plugin';
import { runAction } from '@/shared/ui/actions/run-action';
import DocumentListing from '@/shared/ui/components/DocumentListing';
import useListingPages from '@/shared/ui/components/DocumentListing/use-listing-pages';
import useSocketRefresh from '@/shared/ui/hooks/use-socket-refresh';
import { buildFileFormData } from '@/shared/utils/file';
import { pluginRoutes } from '@volt/contracts/modules/plugin/routes';
import { useMutation } from '@pollium/readable-react/query/useMutation';
import useListingActions from '@/shared/ui/hooks/use-listing-actions';
import useTip from '@/shared/tips/use-tip';
import { dateColumn, statusColumn } from '@/shared/ui/utils/column-presets';
import { createPromiseToastOptions } from '@/shared/ui/utils/toast-options';
import { createListingDeleteConfirmation } from '@/shared/ui/utils/listing-messages';
import { useCallback, useRef } from 'react';
import type { ComponentType } from 'react';
import type { Plugin } from '@volt/contracts/modules/plugin/plugin';
import type { ColumnConfig } from '@/shared/ui/components/DocumentListingTable';
import type { MenuIconProps, MenuOption } from '@/shared/contracts/menu';
import { useNavigate } from 'react-router-dom';
import { TeamAccess, TeamArea } from '@volt/contracts/modules/team/access';
import { readAccess, writeAccess } from '@/modules/team/utils/team/team-access';

const PLUGIN_EVENTS = [SOCKET_PLUGIN_EVENTS.CREATED, SOCKET_PLUGIN_EVENTS.DELETED];
const PLUGIN_RESOURCES = [pluginRoutes.list];

const CLONE_PLUGIN_TOAST_OPTIONS = createPromiseToastOptions({
    loading: 'Cloning plugin...',
    success: 'Plugin cloned',
    error: 'Failed to clone plugin'
});

const IMPORT_PLUGIN_TOAST_OPTIONS = createPromiseToastOptions({
    loading: 'Importing plugin...',
    success: 'Plugin imported',
    error: 'Failed to import plugin'
});

const DELETE_PLUGIN_TOAST_OPTIONS = createPromiseToastOptions({
    loading: 'Deleting plugin...',
    success: 'Plugin deleted',
    error: 'Failed to delete plugin'
});

interface PluginStatusAction {
    status: PluginStatus;
    label: string;
    icon: ComponentType<MenuIconProps>;
    loading: string;
    success: string;
}

const PLUGIN_STATUS_ACTIONS: PluginStatusAction[] = [
    {
        status: PluginStatus.PUBLISHED,
        label: 'Publish',
        icon: Check,
        loading: 'Publishing...',
        success: 'Plugin published'
    },
    {
        status: PluginStatus.DRAFT,
        label: 'Set as Draft',
        icon: FilePen,
        loading: 'Setting as draft...',
        success: 'Plugin set as draft'
    },
    {
        status: PluginStatus.DISABLED,
        label: 'Disable',
        icon: Ban,
        loading: 'Disabling...',
        success: 'Plugin disabled'
    }
];

const COLUMNS: ColumnConfig<Plugin>[] = [
    {
        key: 'modifier.name',
        title: 'Name',
        sortable: true,
        render: (_, plugin) => (
            <span className='font-medium text-foreground'>
                {plugin.modifier?.name}
            </span>
        ),
        skeleton: {
            variant: 'text',
            width: 160
        }
    },
    {
        key: 'modifier.version',
        title: 'Version',
        sortable: true,
        render: (_, plugin) => <span className='tabular-nums'>{plugin.modifier?.version}</span>,
        skeleton: {
            variant: 'text',
            width: 70
        }
    },
    statusColumn<Plugin>('status', 'Status', {
        sortable: true,
        width: 80
    }),
    {
        key: 'exposures',
        title: 'Exposures',
        render: (_, plugin) => (
            <Chip size='sm' className='min-w-6 justify-center px-1.5 tabular-nums'>
                {(plugin.exposures ?? []).length}
            </Chip>
        ),
        skeleton: {
            variant: 'text',
            width: 60
        }
    },
    dateColumn<Plugin>('createdAt', 'Created', { width: 100 })
];

const PluginsListing = () => {
    useTip('plugins-import-export');

    const navigate = useNavigate();
    const importInputRef = useRef<HTMLInputElement>(null);
    const selectedTeam = useSelectedTeam()!;
    const { can } = useTeamAccess();
    const canCreate = can(TeamArea.Plugin, TeamAccess.Write);
    const canUpdate = can(TeamArea.Plugin, TeamAccess.Write);

    const rows = useListingPages(pluginRoutes.list, {}, { copy: pluginCopy });
    useSocketRefresh(PLUGIN_EVENTS, PLUGIN_RESOURCES);

    // All of them are on the plugins' branch, so their answers refresh the listing and the catalog.
    const clonePluginMutation = useMutation(pluginRoutes.clone);
    const updatePluginMutation = useMutation(pluginRoutes.update, { onSuccess: syncPluginEntityCaches });
    const deletePluginMutation = useMutation(pluginRoutes.remove);
    const exportPlugin = useExportPlugin();
    const importPluginMutation = useMutation(pluginRoutes.importPlugin);

    const handleImport = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if(!file) return;

        try{
            await runAction({
                action: () => importPluginMutation.run({ body: buildFileFormData([{ name: 'file', file }]), timeoutMs: 0 }),
                toast: { ...IMPORT_PLUGIN_TOAST_OPTIONS, copy: pluginCopy }
            });
        }finally{
            importInputRef.current!.value = '';
        }
    }, [importPluginMutation]);

    const handleStatusChange = useCallback(async (plugin: Plugin, action: PluginStatusAction) => {
        await runAction({
            action: () => updatePluginMutation.run({ path: { pluginId: plugin._id }, body: { status: action.status } }),
            toast: {
                ...createPromiseToastOptions({
                    loading: action.loading,
                    success: action.success,
                    error: 'Failed to update plugin status'
                }),
                copy: pluginCopy
            }
        });
    }, [updatePluginMutation]);

    const { getMenuOptions: getBaseMenuOptions } = useListingActions<Plugin>({
        actions: {
            edit: {
                label: 'Edit',
                icon: Pencil,
                handler: ({ item }) => navigate(`/plugins/builder?id=${item._id}`),
                requiredAccess: writeAccess(TeamArea.Plugin)
            },
            clone: {
                label: 'Clone',
                icon: Copy,
                handler: async ({ item }) => {
                    await runAction({
                        action: () => clonePluginMutation.run({ path: { teamId: selectedTeam._id, pluginId: item._id } }),
                        toast: { ...CLONE_PLUGIN_TOAST_OPTIONS, copy: pluginCopy },
                        afterSuccess: ({ plugin }) => navigate(`/plugins/builder?id=${plugin._id}`)
                    });
                },
                requiredAccess: writeAccess(TeamArea.Plugin)
            },
            export: {
                label: 'Export',
                icon: Download,
                handler: ({ item }) => exportPlugin({
                    pluginId: item._id,
                    filename: `${item.modifier?.name || item._id}.zip`
                }),
                requiredAccess: readAccess(TeamArea.Plugin)
            },
            delete: {
                handler: async ({ item }) => {
                    await runAction({
                        action: () => deletePluginMutation.run({ path: { pluginId: item._id } }),
                        toast: { ...DELETE_PLUGIN_TOAST_OPTIONS, copy: pluginCopy }
                    });
                },
                confirm: ({ selectedItems }) => createListingDeleteConfirmation<Plugin>({
                    singularName: 'plugin',
                    pluralName: 'plugins',
                    untitledLabel: 'Untitled Plugin',
                    getTitle: (plugin) => plugin.modifier?.name ?? plugin._id
                })(selectedItems),
                requiredAccess: writeAccess(TeamArea.Plugin)
            }
        }
    });

    const getMenuOptions = useCallback((item: Plugin, selectedItems: Plugin[]): MenuOption[] => {
        const baseOptions = getBaseMenuOptions(item, selectedItems);
        if(selectedItems.length > 1){
            return baseOptions;
        }

        const statusOptions: MenuOption[] = canUpdate
            ? PLUGIN_STATUS_ACTIONS
                .filter((action) => item.status !== action.status)
                .map((action) => ({
                    label: action.label,
                    icon: action.icon,
                    onClick: () => handleStatusChange(item, action)
                }))
            : [];

        return [
            ...baseOptions.filter((option) => !option.destructive),
            ...statusOptions,
            ...baseOptions.filter((option) => option.destructive)
        ];
    }, [getBaseMenuOptions, canUpdate, handleStatusChange]);

    return (
        <>
            <DocumentListing<Plugin>
                title='Plugins'
                name='plugins'
                rows={rows}
                columns={COLUMNS}
                getMenuOptions={getMenuOptions}
                onItemClick={(plugin) => {
                    navigate(`/plugins/builder?id=${plugin._id}`);
                    return true;
                }}
                emptyMessage='No plugins found. Create your first plugin!'
                createNew={canCreate ? {
                    buttonTitle: 'New plugin',
                    onCreate: () => navigate('/plugins/builder')
                } : undefined}
                headerActions={canCreate && (
                    <>
                        <input
                            ref={importInputRef}
                            type='file'
                            accept='.zip'
                            onChange={handleImport}
                            style={{ display: 'none' }}
                        />
                        <Button
                            variant='ghost'
                            onPress={() => importInputRef.current?.click()}
                            isDisabled={importPluginMutation.loading}
                            isPending={importPluginMutation.loading}
                        >
                            <Upload size={18} aria-hidden='true' />
                            Import
                        </Button>
                    </>
                )}
            />
        </>
    );
};

export default PluginsListing;
