<script setup>
import { ref, onMounted, onBeforeUnmount, computed, watch } from "vue";
import { useRoute } from "vue-router";
import SignaturePad from "signature_pad";
import { PDFDocument } from "pdf-lib";
import * as pdfjsLib from "pdfjs-dist";
import { uploadSignedPdf, fetchPdf, fetchPdfInfo } from "../utils/api.js";

// --- CONSTANTS ---
const SIGNATURE_WIDTH = 150;
const SIGNATURE_HEIGHT = 50;

// --- ROUTE ---
const route = useRoute();

// --- REFS ---
const pdfCanvas = ref(null);
const sigCanvas = ref(null);
const signatureImg = ref(null);
const manualDocumentId = ref("");
const sigPos = ref({ x: 50, y: 100 });
const documentPath = ref(null);
const pdfFileName = ref(null);
const pdfInfo = ref(null);
const loading = ref(false);
const error = ref(null);
const saveStatus = ref(null); // null, 'saving', 'success', 'error'

// --- NON-REACTIVE STATE ---
let signaturePad;
let loadedPdfBytes = null;
let page = null;
let dragging = false;
let offsetX, offsetY;

// --- COMPUTED ---
const signatureStyle = computed(() => ({
  position: "absolute",
  top: `${sigPos.value.y}px`,
  left: `${sigPos.value.x}px`,
  width: `${SIGNATURE_WIDTH}px`,
  height: `${SIGNATURE_HEIGHT}px`,
  cursor: "move",
}));

// --- LIFECYCLE ---
onMounted(() => {
  signaturePad = new SignaturePad(sigCanvas.value);
  window.addEventListener("mousemove", onMouseMove);
  window.addEventListener("mouseup", stopDrag);
});

onBeforeUnmount(() => {
  window.removeEventListener("mousemove", onMouseMove);
  window.removeEventListener("mouseup", stopDrag);
});

// --- WATCHERS ---
watch(
  () => route.params.id,
  (newId) => {
    if (newId) {
      documentPath.value = newId;
      loadPdfFromServer();
    }
  },
  { immediate: true }
);

// --- PDF LOADERS ---
const loadManualPdf = () => {
  if (!manualDocumentId.value) {
    alert("Please enter a document ID to load.");
    return;
  }
  documentPath.value = manualDocumentId.value;
  loadPdfFromServer();
};

const loadPdfFromServer = async () => {
  if (!documentPath.value) return;
  pdfInfo.value = null;
  pdfFileName.value = null;
  loadedPdfBytes = null;
  page = null;
  saveStatus.value = null;
  error.value = null;
  loading.value = true;

  try {
    const [info, { data: pdfArrayBuffer }] = await Promise.all([
      fetchPdfInfo(documentPath.value),
      fetchPdf(documentPath.value),
    ]);
    pdfInfo.value = info;
    pdfFileName.value = info?.documentPath || "document.pdf";
    loadedPdfBytes = new Uint8Array(pdfArrayBuffer);
    console.log(
      "Loaded PDF bytes:",
      `//cdnjs.cloudflare.com/ajax/libs/pdf.js/${pdfjsLib.version}/pdf.worker.min.js`
    );
    pdfjsLib.GlobalWorkerOptions.workerSrc = `//cdnjs.cloudflare.com/ajax/libs/pdf.js/${pdfjsLib.version}/pdf.worker.min.js`;
    const loadingTask = pdfjsLib.getDocument({ data: loadedPdfBytes.slice(0) });
    const pdf = await loadingTask.promise;
    page = await pdf.getPage(1);
    const context = pdfCanvas.value.getContext("2d");
    const viewport = page.getViewport({ scale: 1.0 });
    pdfCanvas.value.height = viewport.height;
    pdfCanvas.value.width = viewport.width;
    await page.render({ canvasContext: context, viewport }).promise;
  } catch (err) {
    error.value =
      "Failed to load PDF. Please check the document ID and try again.";
    loadedPdfBytes = null;
    pdfFileName.value = null;
    pdfInfo.value = null;
    const ctx = pdfCanvas.value.getContext("2d");
    if (ctx) ctx.clearRect(0, 0, pdfCanvas.value.width, pdfCanvas.value.height);
  } finally {
    loading.value = false;
  }
};

// --- SIGNATURE ---
const clearSignature = () => {
  signaturePad.clear();
  signatureImg.value = null;
};

const applySignature = () => {
  if (signaturePad.isEmpty()) {
    alert("Please provide a signature first.");
    return;
  }
  signatureImg.value = signaturePad.toDataURL();
};

// --- PDF GENERATION ---
const generateSignedPdfBytes = async () => {
  if (!loadedPdfBytes || !signatureImg.value) {
    error.value = "Please load a PDF and apply a signature first.";
    return null;
  }
  if (!page) {
    error.value = "PDF page is not loaded correctly.";
    return null;
  }
  try {
    const pdfDoc = await PDFDocument.load(loadedPdfBytes);
    const firstPage = pdfDoc.getPages()[0];
    const { width: pageWidth, height: pageHeight } = firstPage.getSize();
    const pngImage = await pdfDoc.embedPng(signatureImg.value);
    const canvasRect = pdfCanvas.value.getBoundingClientRect();
    const scaleX = pageWidth / canvasRect.width;
    const scaleY = pageHeight / canvasRect.height;
    const sigPdfX = sigPos.value.x * scaleX;
    const sigPdfY = pageHeight - (sigPos.value.y + SIGNATURE_HEIGHT) * scaleY;
    firstPage.drawImage(pngImage, {
      x: sigPdfX,
      y: sigPdfY,
      width: SIGNATURE_WIDTH * scaleX,
      height: SIGNATURE_HEIGHT * scaleY,
    });
    error.value = null;
    return await pdfDoc.save();
  } catch (e) {
    error.value =
      "Could not generate the signed PDF. See the browser console for details.";
    return null;
  }
};

// --- PDF DOWNLOAD/SAVE ---
const downloadPdf = async () => {
  if (!signatureImg.value && signaturePad && !signaturePad.isEmpty()) {
    signatureImg.value = signaturePad.toDataURL();
  }
  const pdfBytes = await generateSignedPdfBytes();
  if (!pdfBytes) return;
  const blob = new Blob([pdfBytes], { type: "application/pdf" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = pdfFileName.value || "signed-document.pdf";
  link.click();
  URL.revokeObjectURL(link.href);
  link.remove();
};

const saveSignedPdf = async () => {
  if (!documentPath.value) {
    error.value = "No document is loaded to save.";
    return;
  }
  const pdfBytes = await generateSignedPdfBytes();
  if (!pdfBytes) return;
  saveStatus.value = "saving";
  try {
    await uploadSignedPdf(
      documentPath.value,
      pdfBytes,
      pdfInfo.value?.documentPath || "signed-document.pdf"
    );
    saveStatus.value = "success";
    setTimeout(() => (saveStatus.value = null), 3000);
  } catch (err) {
    saveStatus.value = "error";
  }
};

// --- SIGNATURE DRAG ---
const startDrag = (e) => {
  dragging = true;
  offsetX = e.offsetX;
  offsetY = e.offsetY;
};

const onMouseMove = (e) => {
  if (!dragging) return;
  const rect = pdfCanvas.value.getBoundingClientRect();
  sigPos.value.x = e.clientX - rect.left - offsetX;
  sigPos.value.y = e.clientY - rect.top - offsetY;
};

const stopDrag = () => {
  dragging = false;
};
</script>

<template>
  <div>
    <div class="load-controls">
      <p v-if="route.params.id">
        Loading document from URL parameter:
        <strong>{{ route.params.id }}</strong>
      </p>
      <div class="manual-load">
        <input
          type="text"
          v-model="manualDocumentId"
          placeholder="Or enter a Document ID"
        />
        <button @click="loadManualPdf">Load PDF from ID</button>
      </div>
    </div>

    <div class="pdf-container">
      <div v-if="loading" class="loading-overlay">Loading PDF...</div>
      <div v-if="error" class="error-overlay">{{ error }}</div>
      <canvas
        ref="pdfCanvas"
        width="600"
        height="800"
        class="pdf-canvas"
      ></canvas>
      <img
        v-if="signatureImg"
        :src="signatureImg"
        class="signature-image"
        :style="signatureStyle"
        @mousedown="startDrag"
      />
    </div>

    <p v-if="pdfFileName || route.params.id" class="loaded-file-info">
      Loaded: <strong>{{ pdfFileName || "..." }}</strong>
      <span v-if="route.params.id" class="dim-text"
        >(ID: {{ route.params.id }})</span
      >
    </p>

    <h3>Draw Signature:</h3>
    <canvas
      ref="sigCanvas"
      width="300"
      height="100"
      class="signature-pad"
    ></canvas>
    <div>
      <button @click="clearSignature">Clear</button>
      <button @click="applySignature">Apply Signature</button>
    </div>

    <hr class="separator" />

    <div class="actions">
      <button
        @click="downloadPdf"
        :disabled="!loadedPdfBytes || saveStatus === 'saving'"
      >
        Download Signed PDF
      </button>
      <button
        @click="saveSignedPdf"
        :disabled="!loadedPdfBytes || saveStatus === 'saving'"
      >
        {{ saveStatus === "saving" ? "Saving..." : "Save Signed PDF" }}
      </button>
      <p
        v-if="saveStatus === 'success'"
        class="feedback-message success-message"
      >
        Document saved successfully!
      </p>
      <p v-if="saveStatus === 'error'" class="feedback-message error-message">
        Failed to save document. Please try again.
      </p>
    </div>
  </div>
</template>

<style scoped>
.load-controls {
  margin-bottom: 15px;
  padding: 10px;
  background-color: #f9f9f9;
  border: 1px solid #eee;
  border-radius: 4px;
}

.manual-load {
  display: flex;
  gap: 10px;
  align-items: center;
}

.pdf-container {
  position: relative;
  display: inline-block;
  margin-bottom: 15px;
  background-color: #f0f0f0;
  min-height: 500px;
  min-width: 500px;
  display: flex;
  align-items: center;
  justify-content: center;
}

.loading-overlay,
.error-overlay {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background-color: rgba(255, 255, 255, 0.8);
  display: flex;
  justify-content: center;
  align-items: center;
  font-size: 1.2em;
}

.loaded-file-info {
  text-align: center;
  margin-bottom: 5px;
}

canvas {
  margin-bottom: 10px;
  border: 1px solid #ccc;
}

.signature-pad {
  border: 1px solid #000;
}

.signature-image {
  position: absolute;
  cursor: move;
  border: 1px dashed #aaa;
}

button {
  margin-right: 10px;
}

.separator {
  margin: 20px 0;
}

.actions {
  margin-top: 10px;
}

.actions button:disabled {
  background-color: #ccc;
  cursor: not-allowed;
  border-color: #ccc;
}

.feedback-message {
  margin-top: 10px;
  padding: 10px;
  border-radius: 4px;
  font-weight: bold;
}

.dim-text {
  color: #666;
  font-size: 0.9em;
}

.success-message {
  color: #155724;
  background-color: #d4edda;
  border-color: #c3e6cb;
}

.error-message {
  color: #721c24;
  background-color: #f8d7da;
  border-color: #f5c6cb;
}
</style>
