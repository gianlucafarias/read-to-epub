"use strict";

const fs = require("fs");
const path = require("path");

const root = path.resolve(__dirname, "..");
const source = path.join(root, "src/core/epub.js");
const target = path.join(root, "extension/epub.js");

fs.copyFileSync(source, target);
console.log(`Synced ${path.relative(root, source)} -> ${path.relative(root, target)}`);
