// src/utils/api.js
import axios from "axios";

const apiClient = axios.create({
  baseURL: "http://localhost:8010/document/documents",
});

apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    console.error("API Error:", error.response || error.message);
    // We re-throw the error to let the calling component handle UI updates.
    return Promise.reject(error);
  }
);

/**
 * Uploads the signed PDF to the server.
 * @param {string} documentPath - The ID of the document to upload.
 * @param {Uint8Array} pdfBytes - The bytes of the signed PDF.
 * @param {string} filename - The name of the file to upload.
 */
export async function uploadSignedPdf(documentPath, pdfBytes, filename) {
  const formData = new FormData();
  const blob = new Blob([pdfBytes], { type: "application/pdf" });

  formData.append("file", blob, filename);

  try {
    const response = await apiClient.put(`/upload/${documentPath}`, formData);
    console.log("Server response:", response.data);
    return response.data;
  } catch (error) {
    // Let the component handle user-facing error messages.
    throw error;
  }
}

/**
 * Fetches a PDF document from the server.
 * @param {string} documentPath - The path or ID of the document to fetch.
 * @returns {Promise<{data: ArrayBuffer, filename: string | null}>} The PDF data and its filename.
 */
export async function fetchPdf(documentPath) {
  try {
    const response = await apiClient.get(`/docId/${documentPath}`, {
      responseType: "arraybuffer",
    });

    let filename = null;
    const disposition = response.headers["content-disposition"];
    if (disposition) {
      // Extracts filename from "inline; filename="some-filename.pdf""
      const match = /filename="([^"]+)"/.exec(disposition);
      if (match) filename = match[1];
    }

    return { data: response.data, filename };
  } catch (error) {
    throw error; // Interceptor handles logging
  }
}

/**
 * Fetches metadata for a PDF document from the server.
 * @param {string} documentPath - The path or ID of the document to fetch info for.
 * @returns {Promise<any>} The PDF metadata.
 */
export async function fetchPdfInfo(documentPath) {
  try {
    const response = await apiClient.get(`/documentId/${documentPath}`);
    // Handle cases where the API might return an empty array for a valid ID
    if (Array.isArray(response.data) && response.data.length > 0) {
      return response.data[0];
    }
    return null;
  } catch (err) {
    throw err;
  }
}

/**
 * Fetches a list of all PDF documents from the server.
 * @returns {Promise<Array<any>>} A list of PDF documents.
 */
export async function fetchAllPdfs() {
  try {
    const response = await apiClient.get("/");
    return response.data;
  } catch (err) {
    throw err;
  }
}
