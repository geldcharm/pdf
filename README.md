# 🛠️ ToolNest

A collection of free, browser-based tools — inspired by TinyWow. Everything runs
**100% client-side**, so files are never uploaded to a server. That makes it a
perfect fit for **GitHub Pages** (static hosting only).

## Tools

| Tool | Status | What it does |
|------|--------|--------------|
| **Document → PDF** | ✅ Live | Convert Word (`.docx`), Google Docs (exported as `.docx`) and images (JPG/PNG/WebP/GIF) to PDF. |
| Image Compressor | 🔜 Planned | Shrink PNG & JPG files. |
| PDF Splitter | 🔜 Planned | Split a PDF into pages/ranges. |
| PDF Merger | 🔜 Planned | Combine multiple PDFs. |

## How the PDF converter works

- **Images → PDF** — [jsPDF](https://github.com/parallax/jsPDF) places each image on a page.
- **`.docx` → PDF** — [mammoth.js](https://github.com/mwilliamson/mammoth.js) converts the
  document to HTML, then [html2canvas](https://html2canvas.hertzen.com/) + jsPDF render it to PDF.
- **Google Docs** — there's no "Google Doc" file. In Google Docs choose
  **File → Download → Microsoft Word (.docx)**, then drop that file in.

> Note: `.docx → PDF` is a *visual* conversion (the page is rendered, then captured), so
> very complex layouts may differ slightly from Word. Text and standard formatting come
> through well.

## Run locally

It's just static files — any static server works:

```bash
# Python
python -m http.server 8000

# or Node
npx serve .
```

Then open <http://localhost:8000>.

## Deploy to GitHub Pages

1. Create a repo on GitHub and push these files:
   ```bash
   git init
   git add .
   git commit -m "Initial ToolNest site"
   git branch -M main
   git remote add origin https://github.com/<you>/<repo>.git
   git push -u origin main
   ```
2. On GitHub: **Settings → Pages → Build and deployment**.
3. Set **Source: Deploy from a branch**, **Branch: `main` / `root`**, then **Save**.
4. Your site goes live at `https://<you>.github.io/<repo>/` within a minute or two.

No build step required.

## Project structure

```
.
├── index.html                     # Landing page (tool grid)
├── assets/css/style.css           # Shared styles
├── tools/
│   └── pdf-converter/
│       ├── index.html             # Converter UI
│       └── converter.js           # Conversion logic
└── README.md
```
