import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

// The packages a script imports, itself and through the files it imports,
// each with the version the nearest package.json pins. The check of a pull
// request from outside installs these alone, because the whole install needs
// a package that is not published.

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const IMPORTED = /^import\s[^"']*["']([^"']+)["']/gm;

function packageOf(specifier) {
  const parts = specifier.split("/");
  return parts.slice(0, specifier.startsWith("@") ? 2 : 1).join("/");
}

function versionOf(name, file) {
  let folder = dirname(file);
  for (;;) {
    const manifest = join(folder, "package.json");
    if (existsSync(manifest)) {
      const { dependencies, devDependencies } = JSON.parse(
        readFileSync(manifest, "utf8"),
      );
      const version = { ...devDependencies, ...dependencies }[name];
      if (version) return version;
    }
    if (folder === root || folder === dirname(folder)) break;
    folder = dirname(folder);
  }
  throw new Error(
    `${file} imports ${name}, and no package.json above it names a version`,
  );
}

export function packagesOf(entry) {
  const read = new Set();
  const versions = new Map();
  const files = [resolve(root, entry)];
  while (files.length > 0) {
    const file = files.pop();
    if (read.has(file)) continue;
    read.add(file);
    for (const [, specifier] of readFileSync(file, "utf8").matchAll(IMPORTED)) {
      if (specifier.startsWith("node:")) continue;
      if (specifier.startsWith(".")) {
        files.push(resolve(dirname(file), specifier));
      } else {
        const name = packageOf(specifier);
        versions.set(name, versionOf(name, file));
      }
    }
  }
  return [...versions].map(([name, version]) => `${name}@${version}`).sort();
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  console.log(packagesOf(process.argv[2]).join(" "));
}
