import useTrajectoryUpload from '@/modules/trajectory/hooks/trajectory/use-trajectory-upload';
import { useCallback } from 'react';
import FileUploaderContainer, { type FileDropUpload } from '@/shared/ui/components/FileUploaderContainer';
import useLocalGlbHandoff from '@/modules/trajectory/hooks/trajectory/use-local-glb-handoff';
import useFolderSearchParam from '@/shared/ui/hooks/use-folder-search-param';

interface TrajectoryUploaderContainerProps {
    children?: React.ReactNode;
}

export default function TrajectoryUploaderContainer({ children }: TrajectoryUploaderContainerProps) {
    const { currentFolderId } = useFolderSearchParam();
    const { uploadTrajectory } = useTrajectoryUpload(currentFolderId);
    const openLocalGlb = useLocalGlbHandoff();

    const handleFilesDropped = useCallback((uploads: FileDropUpload[]) => {
        if (openLocalGlb(uploads.flatMap(({ files }) => files.map(({ file }) => file)))) return;

        void Promise.allSettled(
            uploads.map(({ files, folderName }) => uploadTrajectory(files, folderName))
        );
    }, [openLocalGlb, uploadTrajectory]);

    return (
        <FileUploaderContainer onFilesDropped={handleFilesDropped}>
            {children}
        </FileUploaderContainer>
    );
}
