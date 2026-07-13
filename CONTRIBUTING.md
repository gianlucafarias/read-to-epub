# Contributing

Thanks for helping improve Read to EPUB.

## Development

```bash
npm install
npm test
```

Run the CLI locally:

```bash
npm run cli -- https://example.com/article
```

Package the Chrome extension:

```bash
npm run package:extension
```

## Pull requests

Before opening a PR:

1. Keep CLI and extension behavior aligned when touching shared EPUB logic.
2. Run `npm test`.
3. Run `npm pack --dry-run` if the package contents changed.
4. Update `README.md` when usage or release steps change.

## Shared core

The EPUB builder lives in `src/core/epub.js`. The extension consumes a copied
version at `extension/epub.js`.

After changing the shared core, run:

```bash
npm run sync:extension-core
```
