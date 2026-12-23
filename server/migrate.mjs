import { migrate } from "./db.mjs";
await migrate();
console.log("WingOS database is ready.");
