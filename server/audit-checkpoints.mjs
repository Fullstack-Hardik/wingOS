import { gzip, gunzip } from "node:zlib";
import { promisify } from "node:util";
const pack = promisify(gzip), unpack = promisify(gunzip);
const ttl = 15 * 60_000;

// Mongo is a recovery path only. Normal polling stays in memory.
export function checkpoints(collection) {
  return {
    async save(id, owner, state, result, error) {
      const value = {state, error, result};
      const json = JSON.stringify(value, (key, item) =>
        ["deep","htmlSource","body","headers","responseHeaders","requestHeaders","cookies","postData","responsePreview"].includes(key) ? undefined : item);
      if (Buffer.byteLength(json) > 4000000) return;
      const data = await pack(json);
      await collection.updateOne({_id:id, owner}, {$set:{expiresAt:new Date(Date.now()+ttl),payload:data.toString("base64")}}, {upsert:true});
    },
    async read(id, owner) {
      const row = await collection.findOne({_id:id, owner, expiresAt:{$gt:new Date()}});
      if (!row) return null;
      return JSON.parse((await unpack(Buffer.from(row.payload,"base64"), {maxOutputLength:4000000})).toString());
    }
  };
}
