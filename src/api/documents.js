import axios from "axios";

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || "http://127.0.0.1:8000",
  // Embedding a big PDF and answering with the local LLM can be slow.
  timeout: 300000,
});

// [{ id, title, source_type, filename, char_count, chunk_count, created_at }]
export const getDocuments = async () => {
  const response = await api.get("/documents");
  return response.data;
};

/**
 * Add content to the knowledge base. Pass either a file OR text:
 *   addDocument({ file })                 // PDF / .txt / .md
 *   addDocument({ text, title: "Notes" }) // pasted text (title optional)
 */
export const addDocument = async ({ file, text, title = "" }, onProgress) => {
  const formData = new FormData();
  if (file) formData.append("file", file);
  if (text) formData.append("text", text);
  if (title.trim()) formData.append("title", title.trim());

  const response = await api.post("/documents", formData, {
    onUploadProgress: (event) => {
      if (onProgress && event.total) {
        onProgress(Math.round((event.loaded / event.total) * 100));
      }
    },
  });
  return response.data;
};

export const deleteDocument = async (id) => {
  await api.delete(`/documents/${id}`);
};

// { answer, sources: [{ number, cited, document_title, page, score, content }] }
export const askDocuments = async (question, documentIds = [], history = []) => {
  const response = await api.post("/documents/ask", {
    question,
    document_ids: documentIds,
    history,
  });
  return response.data;
};
