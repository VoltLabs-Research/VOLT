import { SECRET_KEY_CREATION_MODAL_ID } from '@/modules/team/contracts/modal-ids';
import { Button, Chip } from '@heroui/react';
import { openModal } from '@/shared/ui/modal/use-modal-store';
import { useSelectedTeam } from '@/modules/team/hooks/team/use-selected-team';
import useTeamAccess from '@/modules/team/hooks/team/use-team-access';
import { runAction } from '@/shared/ui/actions/run-action';
import { dateColumn, statusColumn, userColumn } from '@/shared/ui/utils/column-presets';
import { copyTextToClipboard } from '@/shared/ui/utils/copy-to-clipboard';
import { createPromiseToastOptions } from '@/shared/ui/utils/toast-options';
import { SecretKeyCreationModal } from '../SecretKeyCreationModal';
import { secretKeyCopy } from '@/modules/team/i18n/errors';
import useListingPages from '@/shared/ui/components/DocumentListing/use-listing-pages';
import useSocketRefresh from '@/shared/ui/hooks/use-socket-refresh';
import { secretKeyRoutes } from '@volt/contracts/modules/team/routes';
import { useMutation } from '@pollium/readable-react/query/useMutation';
import { useKeyboardShortcut } from '@/shared/ui/hooks/use-keyboard-shortcut';
import useListingActions from '@/shared/ui/hooks/use-listing-actions';
import useTip from '@/shared/tips/use-tip';
import DocumentListing from '@/shared/ui/components/DocumentListing';
import { ChartColumn, ChartLine, Copy, ShieldCheck } from 'lucide-react';
import { useCallback } from 'react';
import type { SecretKey } from '@volt/contracts/modules/team/domain';
import type { ColumnConfig } from '@/shared/ui/components/DocumentListingTable';
import { SOCKET_SECRET_KEY_EVENTS } from '@/modules/socket/events/team';
import { useNavigate } from 'react-router-dom';
import { TeamAccess, TeamArea, teamRoleLabel } from '@volt/contracts/modules/team/access';
import { readAccess, writeAccess } from '@/modules/team/utils/team/team-access';

const SECRET_KEY_EVENTS = [SOCKET_SECRET_KEY_EVENTS.CREATED, SOCKET_SECRET_KEY_EVENTS.DELETED];
const SECRET_KEY_RESOURCES = [secretKeyRoutes.list];

const getDeleteSecretKeyToastOptions = (key: SecretKey) => createPromiseToastOptions({
    loading: `Deleting "${key.name}"...`,
    success: `Secret key "${key.name}" deleted`,
    error: 'Failed to delete secret key'
});

const COLUMNS: ColumnConfig<SecretKey>[] = [
    {
        key: 'name',
        title: 'Name',
        render: (_value, key) => <span className='font-medium text-foreground'>{key.name}</span>,
        skeleton: {
            variant: 'text',
            width: 120
        }
    },
    {
        key: 'keyPrefix',
        title: 'Prefix',
        render: (_value, key) => (
            <Chip color='default' variant='soft' size='sm' className='font-mono'>
                <Chip.Label>{key.keyPrefix}...</Chip.Label>
            </Chip>
        ),
        skeleton: {
            variant: 'text',
            width: 80
        }
    },
    {
        key: 'role',
        title: 'Role',
        render: (_value, key) => teamRoleLabel(key.role),
        skeleton: {
            variant: 'text',
            width: 100
        }
    },
    statusColumn<SecretKey>('isActive', 'Status', {
        width: 70,
        resolveStatus: (_value, key) => key.isActive ? 'active' : 'revoked'
    }),
    userColumn<SecretKey>('createdBy', 'Created By'),
    dateColumn<SecretKey>('lastUsedAt', 'Last Used', {
        width: 110,
        sortable: false,
        fallback: 'Never',
        withTitle: true
    })
];

export default function SecretKeysListing() {
    useTip('secret-keys-quick-create');

    const navigate = useNavigate();
    const { can } = useTeamAccess();
    const canCreate = can(TeamArea.TeamSecretKey, TeamAccess.Write);
    const selectedTeam = useSelectedTeam();
    const rows = useListingPages(secretKeyRoutes.list, { path: { teamId: selectedTeam?._id } }, {
        copy: secretKeyCopy,
        enabled: Boolean(selectedTeam)
    });
    useSocketRefresh(SECRET_KEY_EVENTS, SECRET_KEY_RESOURCES);
    // Both are on the keys' branch, so their answers refresh the list.
    const revokeSecretKeyMutation = useMutation(secretKeyRoutes.revokeById);
    const deleteSecretKeyMutation = useMutation(secretKeyRoutes.deleteById);

    const copySecretKeyPrefix = useCallback(async (key: SecretKey) => {
        await copyTextToClipboard(key.keyPrefix.trim(), {
            successMessage: 'Key prefix copied to clipboard',
            errorMessage: 'Failed to copy key prefix'
        });
    }, []);

    const { getMenuOptions } = useListingActions<SecretKey>({
        actions: {
            viewUsage: {
                label: 'View Usage',
                icon: ChartLine,
                handler: ({ item: key }) => navigate(`/dashboard/settings/secret-keys/${key._id}`),
                requiredAccess: readAccess(TeamArea.TeamSecretKey)
            },
            copy: {
                label: 'Copy Prefix',
                icon: Copy,
                handler: ({ item: key }) => copySecretKeyPrefix(key),
                requiredAccess: readAccess(TeamArea.TeamSecretKey)
            },
            revoke: {
                label: 'Revoke Key',
                icon: ShieldCheck,
                handler: async ({ item: key }) => {
                    if (!selectedTeam?._id) return;
                    await revokeSecretKeyMutation.run({ path: { teamId: selectedTeam._id, secretKeyId: key._id } });
                },
                confirm: ({ selectedItems }) => (
                    selectedItems.length === 1
                        ? `Are you sure you want to revoke the secret key "${selectedItems[0].name}"? Any applications using this key will immediately lose access.`
                        : `Are you sure you want to revoke ${selectedItems.length} secret keys? Any applications using these keys will immediately lose access.`
                ),
                requiredAccess: writeAccess(TeamArea.TeamSecretKey)
            },
            delete: {
                label: 'Delete',
                handler: async ({ item: key }) => {
                    await runAction({
                        action: () => {
                            if (!selectedTeam?._id) return Promise.resolve();
                            return deleteSecretKeyMutation.run({ path: { teamId: selectedTeam._id, secretKeyId: key._id } });
                        },
                        toast: { ...getDeleteSecretKeyToastOptions(key), copy: secretKeyCopy }
                    });
                },
                confirm: ({ selectedItems }) => (
                    selectedItems.length === 1
                        ? `Are you sure you want to permanently delete the secret key "${selectedItems[0].name}"? This action cannot be undone.`
                        : `Are you sure you want to permanently delete ${selectedItems.length} secret keys? This action cannot be undone.`
                ),
                requiredAccess: writeAccess(TeamArea.TeamSecretKey)
            }
        }
    });

    const handleCreateKey = useCallback(() => {
        openModal(SECRET_KEY_CREATION_MODAL_ID);
    }, []);

    const handleOpenMetrics = useCallback(() => {
        navigate('/dashboard/settings/secret-keys/metrics');
    }, [navigate]);

    const handleOpenSecretKey = useCallback((secretKeyId: string) => {
        navigate(`/dashboard/settings/secret-keys/${secretKeyId}`);
    }, [navigate]);

    const getRowMenuOptions = useCallback((item: SecretKey, selectedKeys: SecretKey[]) => {
        const options = getMenuOptions(item, selectedKeys);
        if (item.isActive) {
            return options;
        }

        return options.filter((option) => option.label !== 'Revoke Key');
    }, [getMenuOptions]);

    useKeyboardShortcut('n', handleCreateKey);

    return (
        <>
            <DocumentListing<SecretKey>
                title='Secret Keys'
                name='secret-keys'
                rows={rows}
                columns={COLUMNS}
                getMenuOptions={getRowMenuOptions}
                onItemClick={(secretKey) => {
                    handleOpenSecretKey(secretKey._id);
                    return true;
                }}
                emptyMessage='Create a secret key to authenticate your applications.'
                emptyButtonText='Create new'
                onEmptyButtonClick={handleCreateKey}
                createNew={canCreate ? {
                    buttonTitle: 'Create new',
                    onCreate: handleCreateKey
                } : undefined}
                headerActions={(
                    <Button
                        variant='ghost'
                        onPress={handleOpenMetrics}
                    >
                        <ChartColumn size={18} aria-hidden='true' />
                        Metrics
                    </Button>
                )}
            />
            <SecretKeyCreationModal />
        </>
    );
}
