import assert from "node:assert/strict";
import test from "node:test";
import { fileIconRule, folderIconRule } from "./fileIconRules.ts";

const icon = (path: string) => fileIconRule(path)[0];

test("a known name wins over the extension", () => {
  assert.equal(icon("apps/web/package.json"), "Package");
  assert.equal(icon("a.json"), "Braces");
  assert.equal(icon("pnpm-lock.yaml"), "FileLock2");
  assert.equal(icon("Dockerfile"), "Boxes");
  assert.equal(icon("Dockerfile.dev"), "Boxes");
});

test("env files and tests are known by their shape", () => {
  assert.equal(icon(".env"), "FileKey");
  assert.equal(icon("x/.env.production"), "FileKey");
  assert.equal(icon("a.test.tsx"), "FlaskConical");
  assert.equal(icon("store_test.go"), "FlaskConical");
  assert.equal(icon("store.go"), "FileCode2");
});

test("anything else is a plain file, whatever it is called", () => {
  assert.equal(icon("notes"), "File");
  assert.equal(icon("a.constructor"), "File");
  assert.equal(icon("toString"), "File");
});

test("a folder with a role keeps its icon, others open", () => {
  assert.equal(folderIconRule("app/src", true)[0], folderIconRule("app/src", false)[0]);
  assert.equal(folderIconRule("app/things", false)[0], "Folder");
  assert.equal(folderIconRule("app/things", true)[0], "FolderOpen");
});
