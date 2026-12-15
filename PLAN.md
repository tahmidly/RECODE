# RECODE: plan

Paste a URL, get a folder of clean, editable HTML and CSS that looks the same as the original page.

## What you get per URL

    output/example-com/
      index.html        semantic tags, readable class names, indented
      css/style.css     variables, then one commented block per section
      assets/           images, icons and fonts, stored locally
      report.html       original vs rebuilt, side by side, with match %

Example of the target code style:

    <section class="hero">
      <h1 class="hero-title">Build faster</h1>
      <a class="button button-primary" href="/start">Get started</a>
    </section>

    /* ---------- Hero ---------- */
    .hero {
      display: flex;
      gap: var(--space-lg);
      padding: 96px 24px;
    }

Not allowed in the output: framework class names (`css-1x2y3z`), inline style dumps,
pointless nested divs, tracking scripts, minified code, absolute positioning used to fake a layout.

## How it works

1. **Capture.** Open the URL in real Chrome, scroll to trigger lazy loading, wait for fonts and
   images. Record the DOM, computed styles, matching CSS rules, pseudo-elements and screenshots
   at 1440, 768 and 390 px.
2. **Clean.** Remove scripts, trackers, hidden junk and wrappers that have no visual effect.
3. **Rebuild the HTML.** Detect header, nav, sections, cards, lists and footer. Use semantic tags
   and name classes by their role.
4. **Rebuild the CSS.** Keep the author's layout intent (flex, grid, %, max-width) rather than
   frozen pixel sizes. Merge repeated styles, turn repeated colours, fonts and spacing into
   variables, write media queries, keep hover and focus styles.
5. **Compare.** Screenshot the rebuilt page at the same 3 widths and diff it pixel by pixel.
6. **Repair.** Find the elements that differ, correct their CSS, compare again. Stop at the target
   or when a pass no longer improves the result. Remaining differences are shown in the report.

## The app

A local web page: URL box, live progress, preview at 3 widths, code editor for HTML and CSS with
live preview, match report, ZIP download.

## Tools

- Node 22 (installed) and your installed Chrome, driven by playwright-core
- postcss (CSS), pixelmatch (image diff), prettier (formatting), CodeMirror (editor)
- Optional AI pass for better names and comments. It may only rename and comment, and the result
  is compared again, so it cannot change the design unnoticed.

## Build order

| Step | Build | Done when |
|---|---|---|
| 1 | Capture and assets | A saved page opens offline with its images and fonts |
| 2 | Compare tool | Comparing a page with itself gives 100% |
| 3 | HTML and CSS rebuild | Simple test page matches and the code reads well |
| 4 | Responsive and hover | All 3 widths match |
| 5 | Repair loop | Match % rises between passes on harder pages |
| 6 | App screen and editor | Paste URL to ZIP works start to finish |
| 7 | AI naming (optional) | Names improve, match % does not drop |

The compare tool comes second so every later step is measured, not judged by eye.
Test set: a simple page, a landing page, a Tailwind site, a React site and a long article.

## Targets and limits

- Target: 99%+ pixel match at each of the 3 widths on normal static pages. This is a goal to be
  measured, not a result yet.
- Exact 100% is not always possible: ads, videos, carousels, animations and live data change
  between two loads of even the original page. These are frozen or masked, and the report says so.
- JavaScript behaviour (menus, sliders, forms, carts) is not recreated in version 1.
- Canvas, WebGL and embedded iframes become an image or a placeholder.
- Pages behind a login or bot protection may fail. The app will say so and will not bypass it.
- One URL is one page, not the whole site.
- Use it on sites you own or have permission to copy. Text, images and fonts stay their owners'.
