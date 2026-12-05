import axios from "axios";

const API_URL = import.meta.env.VITE_API_URL || "http://127.0.0.1:8000";

const api = axios.create({
  baseURL: API_URL,
  timeout: 180000,
});

export const getErrorMessage = (err, fallback = "Something went wrong.") => {
  const detail = err?.response?.data?.detail;
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail)) {
    return detail.map((item) => item.msg).filter(Boolean).join("; ");
  }
  if (err?.code === "ECONNABORTED") return "The AI took too long to respond.";
  return err?.message || fallback;
};

export const improveTaskDescription = async (title, notes = "") => {
  const response = await api.post("/ai/improve-task-description", {
    title,
    notes,
  });
  return response.data.description;
};

// { ollama_running, model, model_installed }
export const getAiHealth = async () => {
  const response = await api.get("/ai/health", { timeout: 5000 });
  return response.data;
};

// { answer, task_ids }
export const chatWithTasks = async (message, history = []) => {
  const response = await api.post("/ai/chat", { message, history });
  return response.data;
};

// { summary, stats, task_ids }
export const getTaskSummary = async () => {
  const response = await api.get("/ai/summary");
  return response.data;
};

// { plan, task_ids }
export const getPrioritizedPlan = async () => {
  const response = await api.get("/ai/prioritize");
  return response.data;
};


export const streamChatWithTasks = async (
  message,
  history = [],
  { onChunk, onDone, signal } = {},
) => {
  const response = await fetch(`${API_URL}/ai/chat/stream`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message, history }),
    signal,
  });

  if (!response.ok) {
    let detail = `AI request failed (${response.status}).`;
    try {
      const data = await response.json();
      if (typeof data.detail === "string") detail = data.detail;
    } catch {
      // keep the default message
    }
    throw new Error(detail);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let fullText = "";

  const handleLine = (line) => {
    if (!line.trim()) return;
    const event = JSON.parse(line);
    if (event.type === "text") {
      fullText += event.content;
      onChunk?.(event.content);
    } else if (event.type === "done") {
      onDone?.({ task_ids: event.task_ids, sources: event.sources });
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop(); // keep any incomplete last line
    lines.forEach(handleLine);
  }
  handleLine(buffer + decoder.decode());

  return fullText;
};
