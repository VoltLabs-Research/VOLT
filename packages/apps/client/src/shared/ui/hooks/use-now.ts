import { useSyncExternalStore } from 'react';

const TICK_MS = 30_000;

let now = Date.now();
let timer: ReturnType<typeof setInterval> | null = null;
const listeners = new Set<() => void>();

const subscribe = (listener: () => void): (() => void) => {
    listeners.add(listener);
    if(!timer){
        now = Date.now();
        timer = setInterval(() => {
            now = Date.now();
            listeners.forEach((notify) => notify());
        }, TICK_MS);
    }
    return () => {
        listeners.delete(listener);
        if(!listeners.size && timer){
            clearInterval(timer);
            timer = null;
        }
    };
};

const getNow = (): number => now;

// The current time, redrawn every 30 s from one timer for every caller: a relative time ("Edited 2
// minutes ago") drawn once stays at what it read when the card rendered. A render between ticks reads
// the clock itself, so something made since the last tick never reads as made in the future.
export const useNow = (): number => Math.max(useSyncExternalStore(subscribe, getNow), Date.now());
