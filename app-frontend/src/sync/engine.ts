import { db } from "../db";
import { api, getDeviceId } from "../lib/api";

export async function enqueueDevicePing(note: string) {
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const ping = {
    id,
    note,
    device_id: getDeviceId(),
    updated_at: now,
    version: 1,
    _deleted: false,
  };
  await db.transaction("rw", db.device_pings, db.outbox, async () => {
    await db.device_pings.put(ping);
    await db.outbox.put({
      op_id: crypto.randomUUID(),
      entity: "device_pings",
      entity_id: id,
      op: "upsert",
      payload: ping,
      client_updated_at: now,
      status: "pending",
    });
  });
  return ping;
}

export async function syncNow() {
  const pending = await db.outbox.where("status").equals("pending").toArray();
  if (pending.length > 0) {
    await api.sync.push({
      device_id: getDeviceId(),
      ops: pending.map(({ status: _status, ...op }) => op),
    });
    await db.outbox.bulkPut(pending.map((op) => ({ ...op, status: "synced" as const })));
  }
  const cursorRow = await db._kv.get("sync.cursor");
  const pulled = await api.sync.pull(Number(cursorRow?.value ?? 0));
  await db.transaction("rw", db.device_pings, db._kv, async () => {
    for (const change of pulled.changes) {
      if (change.entity === "device_pings") {
        await db.device_pings.put(change.payload as any);
      }
    }
    await db._kv.put({ key: "sync.cursor", value: pulled.next_cursor });
  });
  return pulled;
}
