/* Document → PDF Converter
   Runs entirely in the browser. No uploads.
   - .docx  → mammoth.js (docx→HTML) → html2canvas → jsPDF
   - images → jsPDF addImage
*/
(function () {
  "use strict";

  const { jsPDF } = window.jspdf;

  // ---- DOM ----
  const dropzone = document.getElementById("dropzone");
  const fileInput = document.getElementById("fileInput");
  const fileListEl = document.getElementById("fileList");
  const optionsEl = document.getElementById("options");
  const convertBtn = document.getElementById("convertBtn");
  const clearBtn = document.getElementById("clearBtn");
  const statusEl = document.getElementById("status");
  const pageSizeSel = document.getElementById("pageSize");
  const imageModeSel = document.getElementById("imageMode");
  const renderArea = document.getElementById("render-area");

  // ---- State ----
  let files = []; // { id, file, kind: 'docx'|'image', status }
  let nextId = 1;
  let converting = false;

  const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];

  // ---- Helpers ----
  function classify(file) {
    const name = file.name.toLowerCase();
    if (name.endsWith(".docx")) return "docx";
    if (IMAGE_TYPES.includes(file.type) || /\.(jpe?g|png|webp|gif)$/.test(name)) return "image";
    return "unsupported";
  }

  function humanSize(bytes) {
    if (bytes < 1024) return bytes + " B";
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
    return (bytes / (1024 * 1024)).toFixed(1) + " MB";
  }

  function iconFor(kind) {
    return kind === "docx" ? "📝" : kind === "image" ? "🖼️" : "❓";
  }

  function setStatus(msg, type, dismissible) {
    statusEl.className = "status-bar" + (type ? " " + type : "");
    if (!msg) { statusEl.textContent = ""; updateButtons(); return; }
    statusEl.textContent = "";
    const span = document.createElement("span");
    span.textContent = msg;
    statusEl.appendChild(span);
    if (dismissible) {
      const x = document.createElement("button");
      x.className = "status-dismiss";
      x.type = "button";
      x.title = "Dismiss";
      x.innerHTML = "&times;";
      x.addEventListener("click", () => setStatus(""));
      statusEl.appendChild(x);
    }
    updateButtons();
  }

  // Enable/disable the action buttons based on current state.
  function updateButtons() {
    const has = files.length > 0;
    convertBtn.disabled = !has || converting;
    // Clear stays available whenever there's anything to reset (files or a message),
    // so a "skipped" error never leaves you stuck.
    clearBtn.disabled = converting || (!has && !statusEl.textContent);
  }

  function baseName(name) {
    return name.replace(/\.[^.]+$/, "");
  }

  // ---- File management ----
  function addFiles(fileArr) {
    const rejected = [];
    for (const file of fileArr) {
      const kind = classify(file);
      if (kind === "unsupported") { rejected.push(file.name); continue; }
      files.push({ id: nextId++, file, kind, status: "ready" });
    }
    renderList();
    if (rejected.length > 0) {
      const hasDoc = rejected.some((n) => /\.doc$/i.test(n));
      let msg = `Skipped ${rejected.length} unsupported file(s): ${rejected.join(", ")}. ` +
                `Only .docx and images (JPG, PNG, WebP, GIF) are supported.`;
      if (hasDoc) {
        msg += ' Tip: a ".doc" is the old Word format — open it in Word or Google Docs and save/download as ".docx".';
      }
      setStatus(msg, "error", true);
    } else {
      setStatus("");
    }
  }

  function removeFile(id) {
    files = files.filter((f) => f.id !== id);
    renderList();
  }

  function clearAll() {
    files = [];
    setStatus("");
    renderList();
  }

  function renderList() {
    fileListEl.innerHTML = "";
    for (const f of files) {
      const li = document.createElement("li");
      li.className = "file-item";
      li.innerHTML = `
        <span class="fi-icon">${iconFor(f.kind)}</span>
        <span class="fi-meta">
          <span class="fi-name"></span>
          <span class="fi-size">${humanSize(f.file.size)}</span>
        </span>
        <span class="fi-status ${f.status === "done" ? "done" : f.status === "error" ? "error" : ""}"></span>
        <button class="fi-remove" title="Remove" data-id="${f.id}">&times;</button>
      `;
      li.querySelector(".fi-name").textContent = f.file.name;
      li.querySelector(".fi-status").textContent =
        f.status === "done" ? "✓ done" : f.status === "error" ? "✕ failed" : "";
      li.querySelector(".fi-remove").addEventListener("click", () => {
        if (!converting) removeFile(f.id);
      });
      fileListEl.appendChild(li);
    }
    const has = files.length > 0;
    const hasImages = files.some((f) => f.kind === "image");
    optionsEl.hidden = !has;
    imageModeSel.parentElement.style.display = hasImages ? "" : "none";
    updateButtons();
  }

  function updateStatus(id, status) {
    const f = files.find((x) => x.id === id);
    if (f) f.status = status;
    renderList();
  }

  // ---- Conversion: images ----
  function readAsDataURL(file) {
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result);
      r.onerror = () => reject(new Error("Could not read file"));
      r.readAsDataURL(file);
    });
  }

  function loadImage(dataUrl) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("Could not load image"));
      img.src = dataUrl;
    });
  }

  function imageFormatFor(dataUrl) {
    if (dataUrl.startsWith("data:image/png")) return "PNG";
    if (dataUrl.startsWith("data:image/webp")) return "WEBP";
    // jsPDF handles GIF as JPEG-ish; JPEG covers the rest
    return "JPEG";
  }

  // Place one image, centered & scaled to fit, onto the current page of `pdf`.
  async function placeImage(pdf, imgFile) {
    const dataUrl = await readAsDataURL(imgFile);
    const img = await loadImage(dataUrl);
    const pw = pdf.internal.pageSize.getWidth();
    const ph = pdf.internal.pageSize.getHeight();
    const margin = 24; // pt
    const maxW = pw - margin * 2;
    const maxH = ph - margin * 2;
    const ratio = Math.min(maxW / img.width, maxH / img.height);
    const w = img.width * ratio;
    const h = img.height * ratio;
    const x = (pw - w) / 2;
    const y = (ph - h) / 2;
    // WEBP is not natively supported by jsPDF addImage; re-encode via canvas to JPEG.
    let format = imageFormatFor(dataUrl);
    let src = dataUrl;
    if (format === "WEBP" || format === "JPEG" && dataUrl.startsWith("data:image/gif")) {
      const c = document.createElement("canvas");
      c.width = img.width; c.height = img.height;
      const ctx = c.getContext("2d");
      ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(img, 0, 0);
      src = c.toDataURL("image/jpeg", 0.92);
      format = "JPEG";
    }
    pdf.addImage(src, format, x, y, w, h);
  }

  async function imagesToOnePdf(imgFiles, pageFormat) {
    const pdf = new jsPDF({ unit: "pt", format: pageFormat });
    for (let i = 0; i < imgFiles.length; i++) {
      if (i > 0) pdf.addPage(pageFormat);
      await placeImage(pdf, imgFiles[i].file);
      updateStatus(imgFiles[i].id, "done");
    }
    return pdf;
  }

  async function imageToOwnPdf(imgFile, pageFormat) {
    const pdf = new jsPDF({ unit: "pt", format: pageFormat });
    await placeImage(pdf, imgFile);
    return pdf;
  }

  // ---- Conversion: docx ----
  // 1 inch = 72pt = 96px. Word's default page margin is 1 inch all round.
  const MARGIN_PT = 72;

  // Is this canvas row (mostly) blank? Used to find safe page-break points
  // in the gaps between lines of text so we never slice through a line.
  function isRowBlank(data, width, y) {
    const start = y * width * 4;
    // Sample every few pixels for speed; treat near-white as blank.
    for (let x = 0; x < width; x += 3) {
      const i = start + x * 4;
      // If pixel is not near-white (or is opaque non-white), the row has content.
      if (data[i] < 250 || data[i + 1] < 250 || data[i + 2] < 250) return false;
    }
    return true;
  }

  // Find the best row to cut a page: the blank row closest to `target`,
  // searching downward from a minimum fill point. Falls back to `target`.
  function findBreak(data, width, sliceStart, target, minFill) {
    const lowerBound = sliceStart + minFill;
    for (let y = target; y > lowerBound; y--) {
      if (isRowBlank(data, width, y)) return y;
    }
    return target; // no gap found (e.g. a tall image/table) — hard cut
  }

  async function docxToPdf(docxFile, pageFormat) {
    const arrayBuffer = await docxFile.arrayBuffer();
    const result = await window.mammoth.convertToHtml({ arrayBuffer });
    renderArea.innerHTML = result.value || "<p>(empty document)</p>";

    // Give the browser a tick to lay out images/fonts.
    await new Promise((r) => setTimeout(r, 60));

    // Render the styled document to a canvas (this reliably captures text).
    const canvas = await window.html2canvas(renderArea, {
      scale: 2,
      backgroundColor: "#ffffff",
      windowWidth: renderArea.scrollWidth,
    });
    renderArea.innerHTML = "";

    const pdf = new jsPDF({ unit: "pt", format: pageFormat });
    const pageW = pdf.internal.pageSize.getWidth();
    const pageH = pdf.internal.pageSize.getHeight();
    const contentWidthPt = pageW - MARGIN_PT * 2;
    const contentHeightPt = pageH - MARGIN_PT * 2;

    // px-per-pt: the canvas width maps onto the content width (inside margins).
    const pxPerPt = canvas.width / contentWidthPt;
    const pageContentPx = Math.floor(contentHeightPt * pxPerPt);
    const minFillPx = Math.floor(pageContentPx * 0.35); // avoid near-empty pages

    // One read of the pixels for whitespace detection across all page breaks.
    const ctx = canvas.getContext("2d");
    const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height).data;

    // Reusable scratch canvas for each page slice.
    const slice = document.createElement("canvas");
    const sliceCtx = slice.getContext("2d");

    let sliceStart = 0;
    let first = true;
    while (sliceStart < canvas.height) {
      let end;
      if (sliceStart + pageContentPx >= canvas.height) {
        end = canvas.height; // last page
      } else {
        end = findBreak(imgData, canvas.width, sliceStart, sliceStart + pageContentPx, minFillPx);
      }
      const sliceH = end - sliceStart;
      if (sliceH <= 0) break; // safety

      slice.width = canvas.width;
      slice.height = sliceH;
      sliceCtx.fillStyle = "#ffffff";
      sliceCtx.fillRect(0, 0, slice.width, slice.height);
      sliceCtx.drawImage(canvas, 0, sliceStart, canvas.width, sliceH, 0, 0, canvas.width, sliceH);

      if (!first) pdf.addPage(pageFormat);
      first = false;
      pdf.addImage(
        slice.toDataURL("image/jpeg", 0.95),
        "JPEG",
        MARGIN_PT,
        MARGIN_PT,
        contentWidthPt,
        sliceH / pxPerPt
      );

      sliceStart = end;
    }

    return pdf;
  }

  // ---- Main convert flow ----
  async function convertAll() {
    if (converting || files.length === 0) return;
    converting = true;
    renderList();
    const pageFormat = pageSizeSel.value; // 'a4' | 'letter'

    const docxFiles = files.filter((f) => f.kind === "docx");
    const imageFiles = files.filter((f) => f.kind === "image");
    let produced = 0;

    try {
      // docx: always one PDF each
      for (const f of docxFiles) {
        setStatus(`Converting “${f.file.name}”…`, "busy");
        try {
          const pdf = await docxToPdf(f.file, pageFormat);
          pdf.save(baseName(f.file.name) + ".pdf");
          updateStatus(f.id, "done");
          produced++;
        } catch (err) {
          console.error(err);
          updateStatus(f.id, "error");
        }
      }

      // images
      if (imageFiles.length > 0) {
        if (imageModeSel.value === "combine") {
          setStatus(`Combining ${imageFiles.length} image(s) into one PDF…`, "busy");
          try {
            const pdf = await imagesToOnePdf(imageFiles, pageFormat);
            pdf.save("images.pdf");
            produced++;
          } catch (err) {
            console.error(err);
            imageFiles.forEach((f) => updateStatus(f.id, "error"));
          }
        } else {
          for (const f of imageFiles) {
            setStatus(`Converting “${f.file.name}”…`, "busy");
            try {
              const pdf = await imageToOwnPdf(f.file, pageFormat);
              pdf.save(baseName(f.file.name) + ".pdf");
              updateStatus(f.id, "done");
              produced++;
            } catch (err) {
              console.error(err);
              updateStatus(f.id, "error");
            }
          }
        }
      }

      const failed = files.filter((f) => f.status === "error").length;
      if (produced > 0 && failed === 0) {
        setStatus(`✓ Done! ${produced} PDF file(s) downloaded.`, "success");
      } else if (produced > 0) {
        setStatus(`Finished with ${failed} failure(s). ${produced} PDF(s) downloaded.`, "error");
      } else {
        setStatus("Conversion failed. Please check your files and try again.", "error");
      }
    } finally {
      converting = false;
      renderList();
    }
  }

  // ---- Wiring ----
  dropzone.addEventListener("click", () => fileInput.click());
  fileInput.addEventListener("change", (e) => {
    addFiles(Array.from(e.target.files));
    fileInput.value = ""; // allow re-selecting same file
  });

  ["dragenter", "dragover"].forEach((ev) =>
    dropzone.addEventListener(ev, (e) => {
      e.preventDefault();
      dropzone.classList.add("dragover");
    })
  );
  ["dragleave", "drop"].forEach((ev) =>
    dropzone.addEventListener(ev, (e) => {
      e.preventDefault();
      dropzone.classList.remove("dragover");
    })
  );
  dropzone.addEventListener("drop", (e) => {
    if (e.dataTransfer && e.dataTransfer.files) {
      addFiles(Array.from(e.dataTransfer.files));
    }
  });

  convertBtn.addEventListener("click", convertAll);
  clearBtn.addEventListener("click", clearAll);

  renderList();
})();
