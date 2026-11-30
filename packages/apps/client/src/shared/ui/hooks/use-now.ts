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

// The current time, every 30 s, from one timer for every caller: a relative time ("Edited 2 minutes
// ago") drawn once stays at what it read when the card rendered.
export const useNow = (): number => useSyncExternalStore(subscribe, getNow);
