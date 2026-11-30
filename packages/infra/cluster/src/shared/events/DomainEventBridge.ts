import type { IDomainEvent } from '@shared/events/IDomainEvent';
import type { EventDispatcher } from '@shared/events/EventDispatcher';
import type { DomainEventClass } from '@shared/events/create-domain-event';
import type { TeamClusterDaemonServerEventMessage } from '@shared/contracts/channel/server-event';
import type {
    BufferedDaemonEventOptions,
    ClusterDaemonEventPublisher,
    ImmediateTransportMessage
} from '@shared/events/cluster-daemon-event-publisher';

interface BufferedMessageEnvelope {
    readonly kind: 'buffered';
    readonly message: TeamClusterDaemonServerEventMessage;
    readonly options?: BufferedDaemonEventOptions;
}

interface ImmediateMessageEnvelope {
    readonly kind: 'immediate';
    readonly message: ImmediateTransportMessage;
}

type TransportMessageEnvelope = BufferedMessageEnvelope | ImmediateMessageEnvelope;

// The link signed the daemon in when it connected, so a message names nothing but what it reports.
type DomainEventTransportMapper<TPayload extends object> = (
    payload: TPayload
) => TransportMessageEnvelope | readonly TransportMessageEnvelope[] | null;

type BoundDomainEventMapper = DomainEventTransportMapper<object>;

export type EventMapperSet = (bridge: DomainEventBridge) => void;

export class DomainEventBridge {
    private readonly mappers = new Map<string, BoundDomainEventMapper>();

    constructor(private readonly publisher: ClusterDaemonEventPublisher) {}

    register<TPayload extends object>(
        eventClass: DomainEventClass<TPayload>,
        mapper: DomainEventTransportMapper<TPayload>
    ): void {
        if (this.mappers.has(eventClass.eventName)) {
            throw new Error(`Domain event already registered with DomainEventBridge: ${eventClass.eventName}`);
        }

        this.mappers.set(eventClass.eventName, (payload) => mapper(payload as TPayload));
    }

    subscribeAll(eventDispatcher: EventDispatcher): void {
        for (const [name, mapper] of this.mappers) {
            eventDispatcher.subscribe(name, (event) => this.handle(event, mapper));
        }
    }

    private handle(
        event: IDomainEvent,
        mapper: BoundDomainEventMapper
    ): void {
        const result = mapper(event.payload);
        if (result === null) {
            return;
        }

        const envelopes = Array.isArray(result) ? result : [result as TransportMessageEnvelope];
        for (const envelope of envelopes) {
            this.emit(envelope);
        }
    }

    private emit(envelope: TransportMessageEnvelope): void {
        if (envelope.kind === 'buffered') {
            this.publisher.emitBufferedMessage(envelope.message, envelope.options);
            return;
        }

        this.publisher.emitMessage(envelope.message);
    }
}
