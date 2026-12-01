import { useEditorStore } from '@/modules/canvas/store/editor';

import { SkipBack, ChevronLeft, Play, ChevronRight, SkipForward, Pause, Square } from 'lucide-react';
import { memo, useCallback, useLayoutEffect, useMemo, useRef } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { Button, Tooltip } from '@heroui/react';

import type { LucideIcon } from 'lucide-react';
import type { RefObject } from 'react';

interface TransportControlsProps {
    trajectoryId?: string;
}

const ICON_STYLE = { width: 13, height: 13 };
const GLYPH_POP: Keyframe[] = [{ opacity: 0, transform: 'scale(0.5)' }, { opacity: 1, transform: 'none' }];
const GLYPH_POP_TIMING: KeyframeAnimationOptions = { duration: 300, easing: 'cubic-bezier(0.34, 1.36, 0.64, 1)' };

interface TransportButtonProps {
    action: string;
    Icon: LucideIcon;
    label: string;
    onPress: () => void;
    glyphRef?: RefObject<SVGSVGElement | null>;
}

// Memoized with stable handlers, so playback, which changes the timestep every frame, leaves the buttons alone.
// A press gives more than HeroUI's 0.97.
const TransportButton = memo(({ action, Icon, label, onPress, glyphRef }: TransportButtonProps) => (
    <Tooltip>
        <Button
            variant='ghost'
            size='sm'
            isIconOnly
            aria-label={label}
            data-transport-action={action}
            className='data-[pressed=true]:scale-[0.88]'
            onPress={onPress}
        >
            <Icon ref={glyphRef} style={ICON_STYLE} />
        </Button>
        <Tooltip.Content placement='top'>{label}</Tooltip.Content>
    </Tooltip>
));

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
            action: 'end',
            Icon: SkipForward,
            label: 'Jump to end',
            onPress: jumpToEnd
        }
    ]), [isPlaying, isPreloading, handleTogglePlay, jumpToStart, prevTimestep, nextTimestep, jumpToEnd]);

    const renderButton = (btn: typeof buttons[number]) => (
        <TransportButton
            key={btn.action}
            action={btn.action}
            Icon={btn.Icon}
            label={btn.label}
            onPress={btn.onPress}
            glyphRef={btn.action === 'play' ? playGlyphRef : undefined}
        />
    );

    // Play, Pause and Stop pop in as they swap. Web Animations, not a CSS animation: in the canvas dock, Chrome
    // (149) left a CSS animation on the freshly mounted glyph painted at its first frame, faded and half its size.
    const playGlyphRef = useRef<SVGSVGElement>(null);
    const playLabel = buttons[2].label;
    const shownPlayLabelRef = useRef(playLabel);
    useLayoutEffect(() => {
        if (shownPlayLabelRef.current === playLabel) return;
        shownPlayLabelRef.current = playLabel;
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        playGlyphRef.current?.animate(GLYPH_POP, GLYPH_POP_TIMING);
    }, [playLabel]);

    const previousButton = buttons[1];
    const playButton = buttons[2];
    const nextButton = buttons[3];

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

export default memo(TransportControls);
