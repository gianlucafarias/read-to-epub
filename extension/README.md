# Read to EPUB Chrome Extension

Local Chrome extension that converts the current readable web page into a clean
`.epub` file.

## Install

1. Open `chrome://extensions`.
2. Enable `Developer mode`.
3. Click `Load unpacked`.
4. Select this folder: `extension/`.
5. Open an article, click the extension icon, and download the EPUB.

## Features

- Detects the main readable article on the current page.
- Uses reader-mode-style extraction: it scores paragraphs, penalizes link-heavy
  blocks, and avoids sidebars, recommendations, comments, ads, and promos.
- Turns the toolbar icon green when it detects an article in the active tab.
- Keeps the toolbar icon gray when no article is detected.
- Lets you select text, right click, and choose `Send to reader` to create an
  EPUB from the exact selection.
- Lets you right click the page and choose `Send to reader` to create an EPUB
  from the detected article.
- Removes navigation, scripts, buttons, ads, forms, and other page chrome.
- Preserves headings, paragraphs, lists, quotes, tables, links, and images.
- Better preserves line breaks from pages that use `div`, `span`, or
  `white-space: pre-line` instead of real paragraphs.
- Embeds images into the EPUB when the website allows them to be downloaded.
- Generates an EPUB 3 file locally. Content is not sent to a server.

## Error Handling

The extension never disables the popup. If it cannot detect an article, it shows
a controlled `No article` state and keeps the UI usable. In those cases, select
the text manually and use right click `Send to reader`.

## Limitations

- Chrome does not allow extensions to read internal pages such as
  `chrome://extensions`.
- Paywalled, login-gated, or heavily client-rendered pages may return little or
  no readable text.
- Some websites block direct image downloads. The EPUB is still created, but
  some images may not be embedded.
- Very large images are skipped to avoid huge EPUB files.

## Recommended Flow

### From the Popup

1. Open the page you want to save.
2. Click `Extract again` if needed.
3. Adjust title or author.
4. Click `Download EPUB`.
5. Send the downloaded file to your reader.

### From Right Click

1. Select the exact fragment you want to save.
2. Right click.
3. Click `Send to reader`.
4. Save the EPUB.

If no text is selected, `Send to reader` tries to extract the main article from
the page.
