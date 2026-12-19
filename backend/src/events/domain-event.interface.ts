export interface DomainEvent<TPayload = unknown> {
  id: string;
  type: string;
  occurredAt: string;
  payload: TPayload;
  correlationId?: string;
}
