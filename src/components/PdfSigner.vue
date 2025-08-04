// components/PdfSigner.vue
<template>
  <div>
    <input type="file" accept="application/pdf" @change="loadPdf" />
    <div v-if="pdfFileName" style="margin-bottom: 10px">
      <strong>Loaded PDF:</strong> {{ pdfFileName }}
    </div>
    <div style="position: relative; display: inline-block">
      <canvas
        ref="pdfCanvas"
        width="600"
        height="800"
        style="border: 1px solid #ccc"
      ></canvas>
      <img
        v-if="signatureImg"
        :src="signatureImg"
        :style="{
          position: 'absolute',
          top: sigPos.y + 'px',
          left: sigPos.x + 'px',
          width: '150px',
          height: '50px',
          cursor: 'move',
        }"
        @mousedown="startDrag"
      />
    </div>

    <h3>Draw Signature:</h3>
    <canvas
      ref="sigCanvas"
      width="300"
      height="100"
      style="border: 1px solid #000"
    ></canvas>
    <div>
      <button @click="clearSignature">Clear</button>
      <button @click="applySignature">Apply Signature</button>
    </div>

    <hr style="margin: 20px 0" />

    <h3>Finalize Document</h3>
    <button @click="downloadPdf">Download Signed PDF</button>

    <div style="margin-top: 10px">
      <label for="docId">Document ID for Saving: </label>
      <input
        type="text"
        id="docId"
        v-model="documentId"
        placeholder="Enter document ID"
      />
      <button @click="saveSignedPdf">Save to Server</button>
    </div>
  </div>
</template>

<script setup>
import { ref, onMounted, onBeforeUnmount } from "vue";
import SignaturePad from "signature_pad";
import { PDFDocument } from "pdf-lib";
import * as pdfjsLib from "pdfjs-dist";
import { uploadSignedPdf } from "../utils/api.js";

const pdfCanvas = ref(null);
const sigCanvas = ref(null);
let signaturePad;
let loadedPdfBytes = null;
let page = null;

const signatureImg = ref(null);
const sigPos = ref({ x: 50, y: 100 });
let dragging = false;
let offsetX, offsetY;
const documentId = ref(""); // To store the document ID for saving
const pdfFileName = ref(""); // To display the loaded PDF file name

onMounted(() => {
  signaturePad = new SignaturePad(sigCanvas.value);
  window.addEventListener("mousemove", onMouseMove);
  window.addEventListener("mouseup", stopDrag);
});

onBeforeUnmount(() => {
  window.removeEventListener("mousemove", onMouseMove);
  window.removeEventListener("mouseup", stopDrag);
});

const loadPdf = async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  pdfFileName.value = file.name;
  const reader = new FileReader();
  reader.readAsArrayBuffer(file);
  reader.onload = async () => {
    const fileBytes = new Uint8Array(reader.result);
    loadedPdfBytes = fileBytes;
    pdfjsLib.GlobalWorkerOptions.workerSrc = `//cdnjs.cloudflare.com/ajax/libs/pdf.js/${pdfjsLib.version}/pdf.worker.min.js`;
    const loadingTask = pdfjsLib.getDocument({ data: fileBytes.slice(0) });
    const pdf = await loadingTask.promise;
    page = await pdf.getPage(1);
    const context = pdfCanvas.value.getContext("2d");
    const viewport = page.getViewport({ scale: 1.5 });
    pdfCanvas.value.height = viewport.height;
    pdfCanvas.value.width = viewport.width;
    await page.render({ canvasContext: context, viewport }).promise;
  };
};

const clearSignature = () => {
  signaturePad.clear();
  signatureImg.value = null;
};

const applySignature = () => {
  signatureImg.value = signaturePad.toDataURL();
};

const generateSignedPdfBytes = async () => {
  if (!loadedPdfBytes || !signatureImg.value) {
    alert("Please load a PDF and apply a signature first.");
    return null;
  }

  try {
    const pdfDoc = await PDFDocument.load(loadedPdfBytes);
    const pages = pdfDoc.getPages();
    const firstPage = pages[0];
    const { height: pageHeight } = firstPage.getSize();

    const pngImage = await pdfDoc.embedPng(signatureImg.value);

    const sigDisplayWidth = 150;
    const sigDisplayHeight = 50;
    const scale = 1.5;

    const sigPdfWidth = sigDisplayWidth / scale;
    const sigPdfHeight = sigDisplayHeight / scale;

    const sigPdfX = sigPos.value.x / scale;
    const sigPdfY = pageHeight - sigPos.value.y / scale - sigPdfHeight;

    firstPage.drawImage(pngImage, {
      x: sigPdfX,
      y: sigPdfY,
      width: sigPdfWidth,
      height: sigPdfHeight,
    });

    return await pdfDoc.save();
  } catch (error) {
    console.error("Failed to generate signed PDF:", error);
    alert(
      "Could not generate the signed PDF. See the browser console for details."
    );
    return null;
  }
};

const downloadPdf = async () => {
  const pdfBytes = await generateSignedPdfBytes();
  if (!pdfBytes) {
    return;
  }

  const blob = new Blob([pdfBytes], { type: "application/pdf" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = "signed-document.pdf";
  link.click();
  URL.revokeObjectURL(link.href);
  link.remove();
};

const saveSignedPdf = async () => {
  if (!documentId.value) {
    alert("Please enter a Document ID.");
    return;
  }

  const pdfBytes = await generateSignedPdfBytes();
  if (!pdfBytes) {
    return;
  }

  try {
    await uploadSignedPdf(documentId.value, pdfBytes, "signed-document.pdf");
  } catch (error) {
    // Error is already handled and alerted in the api utility
  }
};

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

<style scoped>
div {
  margin-bottom: 15px;
}
canvas {
  margin-bottom: 10px;
}
button {
  margin-right: 10px;
}
input[type="text"] {
  margin-right: 10px;
}
</style>
