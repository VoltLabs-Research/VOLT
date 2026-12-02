import logger from '@shared/logger';

type RunJobs = (jobLimit: number, scheduled: boolean) => Promise<void>;

// One batch at a time: a kick that lands while a batch runs is dropped, and the next tick picks up
// whatever it would have run.
export class PeriodicJobRunner {
    #interval: ReturnType<typeof setInterval> | null = null;
    #running = false;

    constructor(
        private readonly name: string,
        private readonly intervalMs: number,
        private readonly runJobs: RunJobs
    ) {}

    start(): void {
        if (this.#interval) {
            return;
        }

        const tick = () => void this.#run(1, true);
        this.#interval = setInterval(tick, this.intervalMs);
        this.#interval.unref();
        tick();
    }

    stop(): void {
        if (!this.#interval) {
            return;
        }

        clearInterval(this.#interval);
        this.#interval = null;
    }

    kick(jobLimit: number = 1): void {
        void this.#run(jobLimit, false);
    }

    async #run(jobLimit: number, scheduled: boolean): Promise<void> {
        if (this.#running) {
            return;
        }

        this.#running = true;
        try {
            await this.runJobs(jobLimit, scheduled);
        } catch (error) {
            logger.error(error, `[${this.name}] Failed to process ${scheduled ? 'tick' : 'manual kick'}`);
        } finally {
            this.#running = false;
        }
    }
}
