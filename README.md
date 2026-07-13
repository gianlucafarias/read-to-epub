# Read to EPUB

[![npm version](https://img.shields.io/npm/v/read-to-epub.svg)](https://www.npmjs.com/package/read-to-epub)
[![CI](https://github.com/gianlucafarias/read-to-epub/actions/workflows/ci.yml/badge.svg)](https://github.com/gianlucafarias/read-to-epub/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](./LICENSE)

Convert readable web articles into `.epub` files from a command-line interface
or a Chrome extension.

- npm package: <https://www.npmjs.com/package/read-to-epub>
- GitHub repository: <https://github.com/gianlucafarias/read-to-epub>

## Features

- Create EPUB files from article URLs.
- Use it globally from the terminal with `read-to-epub` or the short `read`
  alias.
- Use the Chrome extension to convert the current page or selected text.
- Embed supported article images when they are accessible.
- Keep processing local in the browser for the extension.
- Share the same EPUB builder between the CLI and extension.

## Installation

Install globally from npm:

```bash
npm install -g read-to-epub
```

Then run:

```bash
read-to-epub https://example.com/article
```

The package also installs a short alias:

```bash
read https://example.com/article
```

If you run the command without a URL, it prompts for one:

```bash
read-to-epub
```

Prompt:

```text
Pega el link y Enter:
```

Paste the URL, press Enter, and the EPUB is saved in the current directory.

## CLI Usage

Convert a URL:

```bash
read-to-epub https://example.com/article
```

Save to a specific directory:

```bash
read-to-epub https://example.com/article --output ~/Downloads
```

Override title or author:

```bash
read-to-epub https://example.com/article --title "My title"
read-to-epub https://example.com/article --author "Author name"
```

Skip image embedding:

```bash
read-to-epub https://example.com/article --no-images
```

Show help:

```bash
read-to-epub --help
```

## Chrome Extension

The extension lives in:

```text
extension/
```

Load it locally in Chrome:

1. Open `chrome://extensions`.
2. Enable `Developer mode`.
3. Click `Load unpacked`.
4. Select the `extension/` folder.

The extension detects readable articles and updates its toolbar icon when the
current tab looks convertible. If automatic extraction fails, select the text
manually and use right click `Send to reader`.

Package the extension:

```bash
npm run package:extension
```

This generates:

```text
read-to-epub-extension.zip
```

## Project Structure

```text
bin/read-to-epub.js        CLI entrypoint
src/core/epub.js           Shared EPUB builder
src/cli/                   URL fetching, extraction, image handling
extension/                 Chrome MV3 extension
scripts/                   Maintenance scripts
```

The extension uses a copied version of the shared EPUB core:

```text
src/core/epub.js -> extension/epub.js
```

After editing `src/core/epub.js`, sync it into the extension:

```bash
npm run sync:extension-core
```

## Development

Install dependencies:

```bash
npm install
```

Run the CLI locally:

```bash
npm run cli -- https://example.com/article
```

Validate syntax:

```bash
npm test
```

Check what npm will publish:

```bash
npm pack --dry-run
```

## Release

For a patch release:

```bash
npm version patch
npm publish --access public
git push origin main --follow-tags
```

For minor or major releases, replace `patch` with `minor` or `major`.

Before publishing, run:

```bash
npm test
npm pack --dry-run
npm run package:extension
```

## Limitations

- Some websites block automated requests or require login.
- Some websites protect image URLs; if images cannot be fetched, the EPUB is
  still created without those images.
- Non-EPUB-core image formats may be skipped by the CLI.
- If automatic extraction fails, use the Chrome extension and manually select
  the text you want to send.

## Contributing

Contributions are welcome. See [CONTRIBUTING.md](./CONTRIBUTING.md).

## License

MIT. See [LICENSE](./LICENSE).
