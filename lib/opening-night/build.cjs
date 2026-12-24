// Which build is this? One number for the files that count. The command takes it before and after every attempt, and a
// runner takes it of the folder that it really serves: only when the two agree is an answer about this build.
"use strict";

const fs = require("fs");
const path = require("path");
const { createHash } = require("crypto");

class Unusable extends Error {}

// Every file that counts, by name and content. `files` are paths inside the root; without them, the whole root.
function hashBuild(root, files = ["."]) {
  const all = new Set();
  const walk = (p) => {
    if (path.relative(root, p).startsWith("..")) throw new Unusable(`the build lists a file outside its folder: ${path.relative(root, p)}`);
    const st = fs.statSync(p, { throwIfNoEntry: false });
    if (!st) throw new Unusable(`the build has no ${path.relative(root, p) || "folder"}`);
    if (st.isDirectory()) fs.readdirSync(p).filter((n) => n !== ".git" && n !== "node_modules").forEach((n) => walk(path.join(p, n)));
    else all.add(path.relative(root, p));
  };
  files.forEach((f) => walk(path.join(root, f)));
  if (!all.size) throw new Unusable("the build has no files");
  const sum = createHash("sha256");
  for (const f of [...all].sort()) sum.update(`${f}\0${createHash("sha256").update(fs.readFileSync(path.join(root, f))).digest("hex")}\n`);
  return { sha256: sum.digest("hex"), files: all.size };
}

// For a runner: the build in the folder that it serves. The command that started it says which files count.
const buildSeen = (root) => hashBuild(root, JSON.parse(process.env.UAT_BUILD_FILES || '["."]'));

module.exports = { Unusable, buildSeen, hashBuild };
