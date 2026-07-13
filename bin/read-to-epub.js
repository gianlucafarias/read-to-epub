#!/usr/bin/env node
"use strict";

const fs = require("fs/promises");
const path = require("path");
const readline = require("readline/promises");
const { stdin: input, stdout: output } = require("process");

const EpubMaker = require("../src/core/epub.js");
const { extractArticleFromUrl } = require("../src/cli/extract.js");
const { embedImages } = require("../src/cli/images.js");

function parseArgs(argv) {
  const args = {
    url: "",
    outputDir: process.cwd(),
    title: "",
    author: "",
    images: true
  };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];

    if (arg === "-o" || arg === "--output") {
      args.outputDir = path.resolve(argv[index + 1] || ".");
      index += 1;
      continue;
    }

    if (arg === "--title") {
      args.title = argv[index + 1] || "";
      index += 1;
      continue;
    }

    if (arg === "--author") {
      args.author = argv[index + 1] || "";
      index += 1;
      continue;
    }

    if (arg === "--no-images") {
      args.images = false;
      continue;
    }

    if (arg === "-h" || arg === "--help") {
      args.help = true;
      continue;
    }

    if (!args.url) {
      args.url = arg;
    }
  }

  return args;
}

function printHelp() {
  console.log(`Read to EPUB

Usage:
  read-to-epub <url> [options]
  read <url> [options]
  read-to-epub

Options:
  -o, --output <dir>   Carpeta donde guardar el EPUB
  --title <title>      Sobrescribe el titulo detectado
  --author <author>    Sobrescribe el autor detectado
  --no-images          No intenta incrustar imagenes
  -h, --help           Muestra esta ayuda

Ejemplos:
  read-to-epub https://example.com/articulo
  read-to-epub -o ~/Downloads
`);
}

async function askForUrl() {
  const rl = readline.createInterface({ input, output });
  try {
    return (await rl.question("Pega el link y Enter: ")).trim();
  } finally {
    rl.close();
  }
}

function normalizeUrl(value) {
  try {
    const url = new URL(value);
    if (!["http:", "https:"].includes(url.protocol)) {
      throw new Error("Solo se aceptan URLs http o https.");
    }
    return url.href;
  } catch (error) {
    throw new Error(`URL invalida: ${value}`);
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));

  if (args.help) {
    printHelp();
    return;
  }

  const url = normalizeUrl(args.url || await askForUrl());

  console.log("Leyendo pagina...");
  let article = await extractArticleFromUrl(url);

  article = {
    ...article,
    title: args.title || article.title,
    author: args.author || article.author || "Autor desconocido"
  };

  if (args.images) {
    console.log("Incrustando imagenes compatibles...");
    article = await embedImages(article);
  }

  await fs.mkdir(args.outputDir, { recursive: true });

  const filename = EpubMaker.sanitizeFilename(article.title || "articulo");
  const outputPath = path.join(args.outputDir, filename);
  const bytes = EpubMaker.buildZip(EpubMaker.createEpubFiles(article));

  await fs.writeFile(outputPath, Buffer.from(bytes));

  const imageStats = article.imageStats && article.imageStats.total
    ? ` Imagenes: ${article.imageStats.embedded}/${article.imageStats.total}.`
    : "";

  console.log(`EPUB creado: ${outputPath}${imageStats}`);
}

main().catch((error) => {
  console.error(`Error: ${error.message}`);
  process.exitCode = 1;
});
