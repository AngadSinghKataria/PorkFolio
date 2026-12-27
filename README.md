# PorkFolio — The Offline PDF Barn

**42 free, 100% browser-local PDF tools with zero server uploads.**
Every page runs directly in your browser using locally vendored JavaScript (`pdf-lib`, `PDF.js`, `JSZip`, `qrcode-generator`, `diff`) plus optional on-demand WebAssembly (`Tesseract.js` for OCR, `qpdf-wasm` for AES-256 encryption, decryption, and repair). No backend, no build step, no accounts, and no sneaking peeks at your papers — *your papers stay right inside your own barn*.

- **Live GitHub Pages URL**: `https://angadsinghkataria.github.io/PorkFolio/`
- **Zero-backend static layout**: Strictly relative internal/asset paths (`./assets/...`, `../assets/...`) so the site runs identically on a GitHub Pages subpath, a custom domain, or any local static server.

---

## Tool Catalog (42 Offline Stalls)

### Sorting Pens — Organize & Pages (6 tools)
| Tool | Page | Mode |
| :--- | :--- | :--- |
| Merge PDFs | `tools/merge-pdf.html` | 100% Offline JS |
| Split PDF by Page Range | `tools/split-pdf.html` | 100% Offline JS |
| Organize Pages Studio (Reorder, Duplicate, Blank, Delete) | `tools/organize-pages.html` | 100% Offline JS |
| Rotate PDF Pages | `tools/rotate-pdf.html` | 100% Offline JS |
| Extract Specific Pages | `tools/extract-pages.html` | 100% Offline JS |
| Smart Auto-Splitter (Invoice / Chapter / Bookmarks) | `tools/smart-auto-split.html` | Bonus Offline JS |

### Drafting Loft — Edit, Annotate & Redact (6 tools)
| Tool | Page | Mode |
| :--- | :--- | :--- |
| Edit PDF Studio (Text, Fonts, Images, Crop, Shapes, Whiteout) | `tools/edit-pdf.html` | 100% Offline JS |
| Insert Clickable Hyperlinks | `tools/add-links-pdf.html` | 100% Offline JS |
| Annotate & Markup PDF (Highlight, Underline, Strike, Ink, Notes) | `tools/annotate-pdf.html` | 100% Offline JS |
| Permanently Redact PDF (Destructive Pixel-Raster Redaction) | `tools/redact-pdf.html` | 100% Offline JS |
| PII Auto-Redaction Scanner (Aadhaar, PAN, SSN, Cards, IFSC, Email, Phone) | `tools/pii-auto-redact.html` | Bonus Offline JS |
| Find & Replace PDF Text (Cover-and-Overlay) | `tools/find-replace-pdf.html` | Scoped Local JS |

### Branding Iron — Stamp, Number & Layout (6 tools)
| Tool | Page | Mode |
| :--- | :--- | :--- |
| Add Watermark to PDF | `tools/watermark-pdf.html` | 100% Offline JS |
| Add Headers & Footers | `tools/headers-footers-pdf.html` | 100% Offline JS |
| Add Page Numbers | `tools/page-numbers-pdf.html` | 100% Offline JS |
| Add Bates Numbering (+ CSV Index) | `tools/bates-numbering-pdf.html` | 100% Offline JS |
| Crop Page Margins (+ Auto-Trim) | `tools/crop-pdf.html` | 100% Offline JS |
| Resize Page Dimensions (A4, Letter, Legal, Custom) | `tools/resize-pdf.html` | 100% Offline JS |

### Signing Trough — Forms & Signatures (4 tools)
| Tool | Page | Mode |
| :--- | :--- | :--- |
| Fill Interactive PDF Forms | `tools/fill-pdf-forms.html` | 100% Offline JS |
| Create Fillable PDF Forms (Text, Checkbox, Radio, Dropdown) | `tools/create-pdf-forms.html` | 100% Offline JS |
| Sign PDF Electronically (Draw, Type, or Upload + Alpha Cleanup) | `tools/sign-pdf.html` | 100% Offline JS |
| Voice-to-Comment Sticky Notes (Dictation + Audio Attachment) | `tools/voice-sticky-notes.html` | Scoped Local JS |

### Hay Baler — Convert, Compress & Optimize (9 tools)
| Tool | Page | Mode |
| :--- | :--- | :--- |
| Compress PDF Size (Lossless & Raster DPI Modes) | `tools/compress-pdf.html` | 100% Offline JS |
| WhatsApp & Telegram Compressor (Binary-Search Size Caps) | `tools/whatsapp-telegram-compress.html` | Bonus Offline JS |
| Convert PDF to JPG / PNG | `tools/pdf-to-images.html` | 100% Offline JS |
| Convert Images to PDF (with Crop & Rotate) | `tools/images-to-pdf.html` | 100% Offline JS |
| Convert PDF to Plain Text | `tools/pdf-to-text.html` | 100% Offline JS |
| Convert Color PDF to Grayscale | `tools/grayscale-pdf.html` | 100% Offline JS |
| Flatten PDF Layers (AcroForm & Visual Raster) | `tools/flatten-pdf.html` | 100% Offline JS |
| Convert HTML / Markdown to PDF (Local & Pasted Markup) | `tools/html-to-pdf.html` | Scoped Local JS |
| Extract Tables to CSV / JSON | `tools/extract-tables-csv.html` | Scoped Local JS |

### Barn Padlock — OCR, Security & Repair (5 tools)
| Tool | Page | Mode |
| :--- | :--- | :--- |
| OCR Text Recognition (`Tesseract.js`) | `tools/ocr-pdf.html` | Lazy WASM Offline |
| Password Protect & Restrict PDF (`qpdf-wasm` AES-256) | `tools/protect-pdf.html` | Lazy WASM Offline |
| Remove PDF Password (`qpdf-wasm` with Known Password) | `tools/unlock-pdf.html` | Lazy WASM Offline |
| Repair Corrupted PDF (`qpdf-wasm` Xref/Trailer Rebuild) | `tools/repair-pdf.html` | Lazy WASM Offline |
| SHA-256 Verification Badge & Verifier (Web Crypto) | `tools/sha256-verify-badge.html` | Scoped Local JS |

### Clever Pig Workshop — Bonus Tools (6 tools)
| Tool | Page | Mode |
| :--- | :--- | :--- |
| Compare Two PDFs (Text Diff + Visual Pixel Heatmap) | `tools/compare-pdf.html` | 100% Offline JS |
| Nighttime Dark-Mode Reader (OLED Dark, Sepia, Amber) | `tools/dark-mode-reader.html` | Bonus Offline JS |
| Camera Glare & Shadow Remover | `tools/scan-glare-remover.html` | Bonus Offline JS |
| Bulk CSV Mail-Merge PDF Generator | `tools/csv-mail-merge-pdf.html` | Bonus Offline JS |
| Receipt & Invoice CSV / JSON Exporter | `tools/receipt-invoice-exporter.html` | Scoped Local JS |
| Static QR Code PDF Embedder (URL, UPI, Wi-Fi, vCard) | `tools/qr-embed-pdf.html` | Scoped Local JS |

---

## Local Static Preview

Because PorkFolio uses native ES modules (`type="module"`), serve it from any static HTTP server (no build step or `npm install` needed):

```bash
# Python 3
python3 -m http.server 8080

# Or Node.js
npx serve . -l 8080
```

Then open `http://localhost:8080/` in your browser.

---

## GitHub Pages Deployment Setup

1. Ensure the repository is **public** (or hosted on GitHub Pro/Team/Enterprise, which supports private GitHub Pages).
2. Go to **Settings → Pages → Build and deployment → Source** and choose **GitHub Actions**.
3. Merge your changes into `main`. The included `.github/workflows/pages.yml` workflow will automatically publish the static site (with `.nojekyll`, `robots.txt`, and `sitemap.xml`) to `https://angadsinghkataria.github.io/PorkFolio/`.
