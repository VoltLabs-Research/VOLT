import PluginExposureTable from '@/modules/plugin/components/listing/PluginExposureTable';
import { useSelectedTeam } from '@/modules/team/hooks/team/use-selected-team';
import TrajectoryPicker from '@/modules/trajectory/components/TrajectoryPicker';
import { useQuery } from '@pollium/readable-react/query/useQuery';
import { trajectoryRoutes } from '@volt/contracts/modules/trajectory/routes';
import { useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';

const PluginListingPage = () => {
    const params = useParams();
    const pluginId = params.pluginId ?? '';
    const exposureName = params.exposureName;
    const trajectoryId = params.trajectoryId;

    const rawExposureId = params.exposureId;
    const exposureId = rawExposureId && rawExposureId !== 'undefined' && rawExposureId !== 'null'
        ? rawExposureId
        : undefined;

    const navigate = useNavigate();
    const team = useSelectedTeam()!;
    // Names the picked trajectory on the picker, which lists them only while it is open.
    const trajectoryQuery = useQuery(trajectoryRoutes.get, trajectoryId ? { path: { trajectoryId } } : null);

    const handleTrajectorySelect = useCallback((value: string | null) => {
        if(!exposureId && !exposureName){
            return;
        }

        const pluginPath = value
            ? `/dashboard/trajectory/${value}/plugins/${pluginId}`
            : `/dashboard/plugins/${pluginId}`;

        navigate(exposureId
            ? `${pluginPath}/exposure/${exposureId}/listing`
            : `${pluginPath}/listing/${exposureName}`);
    }, [navigate, pluginId, exposureName, exposureId]);

    return (
        <PluginExposureTable
            pluginId={pluginId}
            exposureName={exposureName}
            exposureId={exposureId}
            trajectoryId={trajectoryId}
            teamId={team._id}
            showTrajectoryColumn={!trajectoryId}
            headerActions={
                <TrajectoryPicker
                    value={trajectoryId ?? null}
                    valueLabel={trajectoryQuery.data?._id === trajectoryId ? trajectoryQuery.data?.name : undefined}
                    onChange={handleTrajectorySelect}
                />
            }
        />
    );
};

export default PluginListingPage;
