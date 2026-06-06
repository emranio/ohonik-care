import Dexie, { type EntityTable } from "dexie";

export type DevicePing = {
  id: string;
  note: string;
  device_id: string;
  updated_at: string;
  version: number;
  _deleted: boolean;
};

export type OutboxOp = {
  op_id: string;
  entity: "device_pings";
  entity_id: string;
  op: "upsert" | "delete";
  payload: Record<string, unknown>;
  client_updated_at: string;
  status: "pending" | "synced" | "failed";
};

export const db = new Dexie("ohonik-care") as Dexie & {
  device_pings: EntityTable<DevicePing, "id">;
  outbox: EntityTable<OutboxOp, "op_id">;
  _kv: EntityTable<{ key: string; value: unknown }, "key">;
};

db.version(1).stores({
  device_pings: "id, updated_at",
  outbox: "op_id, status, entity, entity_id, client_updated_at",
  _kv: "key",
});
