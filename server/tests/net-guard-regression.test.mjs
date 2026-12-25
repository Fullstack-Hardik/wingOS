import test from "node:test";
import assert from "node:assert/strict";
import { isPrivateOrReservedIP, validateOutboundUrl } from "../net-guard.mjs";
test("reserved addresses fail closed", () => {
 for (const ip of ["127.0.0.1","10.0.0.1","169.254.169.254","::1","::ffff:7f00:1","::ffff:a00:1","64:ff9b::a00:1","2002:a00:1::","fc00::1","fe80::1"]) assert.equal(isPrivateOrReservedIP(ip),true,ip);
});
test("public addresses remain accepted", () => {
 for (const ip of ["8.8.8.8","2606:4700::1111"]) assert.equal(isPrivateOrReservedIP(ip),false,ip);
});
test("outbound guard rejects private literals and credentials", async () => {
 for (const url of ["http://[::ffff:7f00:1]/","http://169.254.169.254/","https://user:pass@example.com/"]) await assert.rejects(validateOutboundUrl(url));
});
