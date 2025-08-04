// components/PdfSigner.vue
<script setup>
import { PDFDocument } from "pdf-lib";
import * as pdfjsLib from "pdfjs-dist/build/pdf.js";
import SignaturePad from "signature_pad";
import { onBeforeUnmount, onMounted, ref, watch, nextTick } from "vue";
import { useRoute } from "vue-router";
import { fetchPdf, fetchPdfInfo, uploadSignedPdf } from "../utils/api.js";

const route = useRoute();
const documentPath = ref(route.params.id);
const pdfCanvas = ref(null);
const sigCanvas = ref(null);
let signaturePad;
let loadedPdfBytes = null;
let page = null;

const signatureImg = ref(null);
const sigPos = ref({ x: 50, y: 100 });
let dragging = false;
let offsetX, offsetY;
const pdfFileName = ref(""); // To store and display the loaded PDF's name
const pdfInfo = ref(null); // To store and display the PDF metadata

onMounted(() => {
  signaturePad = new SignaturePad(sigCanvas.value);
  window.addEventListener("mousemove", onMouseMove);
  window.addEventListener("mouseup", stopDrag);

  // If route param exists, load PDF automatically
  if (route.params.id) {
    documentPath.value = route.params.id;
    loadPdfFromServer();
  }
});

onBeforeUnmount(() => {
  window.removeEventListener("mousemove", onMouseMove);
  window.removeEventListener("mouseup", stopDrag);
});

// Watch for route param changes and reload PDF if needed
watch(
  () => route.params.id,
  (newId) => {
    if (newId) {
      documentPath.value = newId;
      loadPdfFromServer();
    }
  }
);

const loadPdfFromServer = async () => {
  if (!documentPath.value) {
    alert("Please enter a Document Path.");
    return;
  }
  // Clear previous info
  pdfInfo.value = null;
  pdfFileName.value = "";

  try {
    // Fetch both PDF info and content in parallel
    const [info, { data: pdfArrayBuffer }] = await Promise.all([
      fetchPdfInfo(documentPath.value),
      fetchPdf(documentPath.value),
    ]);

    pdfInfo.value = info;
    console.log("PDF Info:", pdfInfo.value["documentPath"]);
    pdfFileName.value = pdfInfo.value["documentPath"] || "document.pdf"; // Fallback filename

    const fileBytes = new Uint8Array(pdfArrayBuffer);
    loadedPdfBytes = fileBytes; // Keep original bytes for pdf-lib
    pdfjsLib.GlobalWorkerOptions.workerSrc = `//cdnjs.cloudflare.com/ajax/libs/pdf.js/${pdfjsLib.version}/pdf.worker.min.js`;

    // Pass a copy of the bytes to pdf.js to avoid detaching the buffer
    const loadingTask = pdfjsLib.getDocument({ data: fileBytes.slice(0) });
    const pdf = await loadingTask.promise;
    page = await pdf.getPage(1);
    await nextTick();
    const context = pdfCanvas.value.getContext("2d");
    const viewport = page.getViewport({ scale: 1.5 });
    pdfCanvas.value.height = viewport.height;
    pdfCanvas.value.width = viewport.width;
    await page.render({ canvasContext: context, viewport }).promise;
  } catch (error) {
    // Error is already handled and alerted in the api utility
    // but we should clear the state here too
    loadedPdfBytes = null;
    pdfFileName.value = "";
    pdfInfo.value = null;
    const ctx = pdfCanvas.value.getContext("2d");
    if (ctx) {
      ctx.clearRect(0, 0, pdfCanvas.value.width, pdfCanvas.value.height);
    }
  }
};

const clearSignature = () => {
  signaturePad.clear();
  signatureImg.value = null;
};

const applySignature = () => {
  signaturePad.penColor = "blue";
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
    const { width: pageWidth, height: pageHeight } = firstPage.getSize();

    const pngImage = await pdfDoc.embedPng(signatureImg.value);

    // Get the displayed size of the canvas and signature
    const canvasRect = pdfCanvas.value.getBoundingClientRect();
    // Use the same size as the signature image overlay
    const sigDisplayWidth = 500; // px, matches <img> and <canvas>
    const sigDisplayHeight = 200; // px

    // Calculate the ratio of PDF points to browser pixels
    const scaleX = pageWidth / canvasRect.width;
    const scaleY = pageHeight / canvasRect.height;

    // Correct Y position calculation to match canvas display
    const sigPdfX = sigPos.value.x * scaleX;
    const sigPdfY = sigPos.value.y * scaleY;

    firstPage.drawImage(pngImage, {
      x: sigPdfX,
      y: pageHeight - sigPdfY - sigDisplayHeight * scaleY,
      width: sigDisplayWidth * scaleX,
      height: sigDisplayHeight * scaleY,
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
  link.download = pdfInfo.value["documentPath"];
  link.click();
  URL.revokeObjectURL(link.href);
  link.remove();
};

const saveSignedPdf = async () => {
  if (!documentPath.value) {
    alert("Please enter a Document Path.");
    return;
  }

  const pdfBytes = await generateSignedPdfBytes();
  if (!pdfBytes) {
    return;
  }

  try {
    await uploadSignedPdf(
      documentPath.value,
      pdfBytes,
      pdfInfo.value["documentPath"] || "signed-document.pdf"
    );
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

// Example: navigating to a document sign page
// const goToSignDocument = async (documentId) => {
//     try {
//         await router.push(`/sign-document/${documentId}`);
//     } catch (err) {
//         // Optionally show a toast or log the error
//         console.error('Navigation error:', err);
//     }
// };
</script>

<template>
  <div class="center-container">
    <div style="position: relative; display: inline-block">
      <p v-if="pdfFileName" style="text-align: center; margin-bottom: 5px">
        Loaded: <strong>{{ pdfFileName }}</strong>
      </p>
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
          width: '500px',
          height: '200px',
          cursor: 'move',
        }"
        @mousedown="startDrag"
      />
    </div>

    <h3>Draw Signature:</h3>
    <canvas
      ref="sigCanvas"
      width="500"
      height="200"
      style="border: 1px solid #000"
    ></canvas>
    <div>
      <button @click="clearSignature">Clear</button>
      <button @click="applySignature">Apply Signature</button>
    </div>

    <hr style="margin: 20px 0" />

    <h3>Finalize Document</h3>
    <button @click="downloadPdf">Download Signed PDF</button>
    <button @click="saveSignedPdf">Save to Server</button>

    <div style="margin-top: 10px">
      <!-- <label for="docPath">Document Path: </label>
      <input
        type="text"
        id="docPath"
        v-model="documentPath"
        placeholder="Enter document path (e.g. 1)"
      />
      <button @click="loadPdfFromServer">Load from Server</button> -->
    </div>
    <div
      v-if="pdfInfo"
      style="
        margin-top: 10px;
        border: 1px solid #eee;
        padding: 10px;
        text-align: left;
      "
    >
      <h4>PDF Info:</h4>
      <pre>{{ JSON.stringify(pdfInfo, null, 2) }}</pre>
    </div>
  </div>
</template>

<style scoped>
.center-container {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
}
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
