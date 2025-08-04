// src/utils/pdfUtils.js
import { PDFDocument } from "pdf-lib";

function base64ToUint8Array(base64) {
  const binaryString = atob(base64.split(",")[1]);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes;
}

export async function generateSignedPdfBytes(
  loadedPdfBytes,
  signatureImg,
  sigPos,
  pdfCanvas
) {
  if (!loadedPdfBytes || !signatureImg) return null;

  let pngBytes;
  if (signatureImg.startsWith("data:image")) {
    pngBytes = base64ToUint8Array(signatureImg);
  } else {
    pngBytes = await fetch(signatureImg).then((res) => res.arrayBuffer());
  }

  const pdfDoc = await PDFDocument.load(loadedPdfBytes);
  const pngImage = await pdfDoc.embedPng(pngBytes);
  const page = pdfDoc.getPages()[0];
  const canvasRect = pdfCanvas.getBoundingClientRect();
  const pdfWidth = page.getWidth();
  const pdfHeight = page.getHeight();
  const xRatio = pdfWidth / canvasRect.width;
  const yRatio = pdfHeight / canvasRect.height;

  page.drawImage(pngImage, {
    x: sigPos.x * xRatio,
    y: pdfHeight - sigPos.y * yRatio - 50 * yRatio,
    width: 150 * xRatio,
    height: 50 * yRatio,
  });

  return await pdfDoc.save();
}
