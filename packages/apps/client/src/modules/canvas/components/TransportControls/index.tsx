import { useEditorStore } from '@/modules/canvas/store/editor';

import { SkipBack, Rewind, ChevronLeft, Play, ChevronRight, FastForward, SkipForward, Pause, Square } from 'lucide-react';
import { useCallback, useMemo } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { Button, Tooltip } from '@heroui/react';

interface TransportControlsProps {
    trajectoryId?: string;
}

const ICON_STYLE = { width: 13, height: 13 };

const TransportControls = ({ trajectoryId }: TransportControlsProps) => {
    const {
        isPlaying,
        isPreloading,
        togglePlay,
        stepTimestep,
        seekTimestep
    } = useEditorStore(useShallow((state) => ({
        isPlaying: state.isPlaying,
        isPreloading: Boolean(state.isPreloading),
        togglePlay: state.togglePlay,
        stepTimestep: state.stepTimestep,
        seekTimestep: state.seekTimestep
    })));

    // The store steps through the frames playback goes through, as the keyboard and timeline do.
    const jumpToStart = useCallback(() => seekTimestep('first'), [seekTimestep]);
    const jumpToEnd = useCallback(() => seekTimestep('last'), [seekTimestep]);
    const jumpBack10 = useCallback(() => stepTimestep(-10), [stepTimestep]);
    const jumpForward10 = useCallback(() => stepTimestep(10), [stepTimestep]);
    const prevTimestep = useCallback(() => stepTimestep(-1), [stepTimestep]);
    const nextTimestep = useCallback(() => stepTimestep(1), [stepTimestep]);

    const handleTogglePlay = useCallback(() => {
        togglePlay({ trajectoryId });
    }, [togglePlay, trajectoryId]);

    const buttons = useMemo(() => ([
        {
            action: 'start',
            Icon: SkipBack,
            label: 'Jump to start',
            onPress: jumpToStart
        },
        {
            action: 'back-10',
            Icon: Rewind,
            label: 'Back 10 timesteps',
            onPress: jumpBack10
        },
        {
            action: 'previous',
            Icon: ChevronLeft,
            label: 'Previous timestep',
            onPress: prevTimestep
        },
        // While Play caches frames, PlaybackCachingIsland shows the progress; the button only turns
        // into Stop, drawn like its neighbours, and pressing it cancels.
        {
            action: 'play',
            Icon: isPreloading ? Square : isPlaying ? Pause : Play,
            label: isPreloading ? 'Cancel caching' : isPlaying ? 'Pause' : 'Play',
            onPress: handleTogglePlay
        },
        {
            action: 'next',
            Icon: ChevronRight,
            label: 'Next timestep',
            onPress: nextTimestep
        },
        {
            action: 'forward-10',
            Icon: FastForward,
            label: 'Forward 10 timesteps',
            onPress: jumpForward10
        },
        {
            action: 'end',
            Icon: SkipForward,
            label: 'Jump to end',
            onPress: jumpToEnd
        }
    ]), [isPlaying, isPreloading, handleTogglePlay, jumpToStart, jumpBack10, prevTimestep, nextTimestep, jumpForward10, jumpToEnd]);

    const renderButton = (btn: typeof buttons[number]) => (
        <Tooltip key={btn.action}>
            <Button
                variant='ghost'
                size='sm'
                isIconOnly
                aria-label={btn.label}
                data-transport-action={btn.action}
                onPress={btn.onPress}
            >
                <btn.Icon style={ICON_STYLE} />
            </Button>
            <Tooltip.Content placement='top'>{btn.label}</Tooltip.Content>
        </Tooltip>
    );

    const previousButton = buttons[2];
    const playButton = buttons[3];
    const nextButton = buttons[4];

    return (
        <>
            <div className='flex flex-row items-center gap-0.5 max-md:hidden'>
                {buttons.map(renderButton)}
            </div>
            <div className='hidden max-md:contents'>
                <div className='flex flex-row items-center max-md:flex-none max-md:gap-0.5 max-md:[&_button]:size-7 max-md:[&_button]:min-h-7'>
                    {renderButton(previousButton)}
                    {renderButton(nextButton)}
                </div>
                <div className='flex flex-row items-center max-md:flex-none max-md:gap-0.5 max-md:[&_button]:size-7 max-md:[&_button]:min-h-7'>
                    {renderButton(playButton)}
                </div>
            </div>
        </>
    );
};

export default TransportControls;
