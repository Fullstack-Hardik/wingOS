import { htmlInfo } from "../client/page-info.mjs";
import assert from "node:assert/strict";
assert.deepEqual(
  htmlInfo(
    '<title>My store</title><meta name="description" content="test"><h1>Hello</h1><img><img alt=""><script>throw Error()</script>',
  ),
  { title: "My store", description: true, h1: 1, images: 2, missingAlt: 1 },
);
console.log("Inert HTML analysis passed.");
