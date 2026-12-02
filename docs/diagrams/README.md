# Diagrams

`architecture.html` is the source of the "How it works" diagram in the main README. It is a self-contained HTML page (CSS and inline SVG), rendered to two PNGs:

- `docs/images/architecture-light.png`
- `docs/images/architecture-dark.png`

To update the diagram, edit `architecture.html`, then render both images from the repo root:

```bash
node docs/diagrams/render.cjs
```

The script uses Playwright's Chromium (`npx playwright install chromium` if it is missing) and renders at 800 CSS px wide with a device scale factor of 2. Open `architecture.html?theme=dark` in a browser to preview the dark variant.

Icons are from [Lucide](https://lucide.dev), used under the ISC license.
