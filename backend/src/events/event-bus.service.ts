import { EventEmitter } from 'node:events';
import { Injectable } from '@nestjs/common';
import type { DomainEvent } from './domain-event.interface';

export type DomainEventHandler<TEvent extends DomainEvent = DomainEvent> = (
  event: TEvent,
) => void | Promise<void>;

@Injectable()
export class EventBusService {
  private readonly emitter = new EventEmitter();

  publish<TEvent extends DomainEvent>(event: TEvent): void {
    this.emitter.emit(event.type, event);
  }

  /**
   * Await every listener. Phase 3 uses this for in-app notification writes so
   * the business request cannot finish before its synchronous side effect.
   */
  async publishAsync<TEvent extends DomainEvent>(event: TEvent): Promise<void> {
    const listeners = this.emitter.listeners(event.type);
    await Promise.all(
      listeners.map(async (listener) => {
        await listener(event);
      }),
    );
  }

  subscribe<TEvent extends DomainEvent>(
    type: string,
    handler: DomainEventHandler<TEvent>,
  ): () => void {
    const listener = (event: DomainEvent): void => {
      void handler(event as TEvent);
    };
    this.emitter.on(type, listener);
    return () => this.emitter.off(type, listener);
  }

  subscribeAsync<TEvent extends DomainEvent>(
    type: string,
    handler: DomainEventHandler<TEvent>,
  ): () => void {
    this.emitter.on(type, handler as (event: DomainEvent) => void | Promise<void>);
    return () => this.emitter.off(type, handler as (event: DomainEvent) => void | Promise<void>);
  }

  listenerCount(type: string): number {
    return this.emitter.listenerCount(type);
  }
}
