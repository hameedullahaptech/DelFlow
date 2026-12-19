export interface ActivityActor {
  id: string;
  name: string;
}

export interface ActivityItem {
  id: string;
  action: string;
  description: string;
  entityType: string;
  entityId: string;
  actor: ActivityActor | null;
  createdAt: string;
}

export interface ActivityList {
  items: ActivityItem[];
  meta: { total: number; page: number; pageSize: number };
}

export interface ListActivityQuery {
  page: number;
  pageSize: number;
}
