import { useEffect, useRef, useState } from "react";

import {
  Alert,
  Box,
  Chip,
  CircularProgress,
  Drawer,
  IconButton,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";

import AutoAwesomeRoundedIcon from "@mui/icons-material/AutoAwesomeRounded";
import CloseRoundedIcon from "@mui/icons-material/CloseRounded";
import DeleteSweepOutlinedIcon from "@mui/icons-material/DeleteSweepOutlined";
import SendRoundedIcon from "@mui/icons-material/SendRounded";
import StopRoundedIcon from "@mui/icons-material/StopRounded";

import {
  getAiHealth,
  getErrorMessage,
  getPrioritizedPlan,
  getTaskSummary,
  streamChatWithTasks,
} from "../api/ai";

const primary = "#5746E8";

const quickActions = [
  { label: "Summarize my tasks", kind: "summary" },
  { label: "What should I do first?", kind: "prioritize" },
  { label: "What's due this week?", kind: "chat" },
  { label: "What is overdue?", kind: "chat" },
];

// Renders the answer text, turning citations into small markers:
//   [#12] -> clickable task chip     [D1] -> document source marker
function MessageText({ text, tasksById, onTaskClick }) {
  // split() with 2 capture groups gives: text, kind, number, text, kind, ...
  const parts = text.split(/\[(#|D)(\d+)\]/g);
  const nodes = [];

  for (let i = 0; i < parts.length; i += 3) {
    if (parts[i]) nodes.push(<span key={`t${i}`}>{parts[i]}</span>);
    if (i + 2 >= parts.length) break;

    const kind = parts[i + 1];
    const number = parts[i + 2];

    if (kind === "D") {
      nodes.push(
        <Box
          key={`d${i}`}
          component="sup"
          sx={{ mx: 0.2, fontSize: 10.5, fontWeight: 800, color: "#0E7C66" }}
        >
          [{number}]
        </Box>,
      );
      continue;
    }

    const task = tasksById.get(Number(number));
    nodes.push(
      <Chip
        key={`k${i}`}
        size="small"
        label={`#${number}`}
        title={task?.title}
        clickable={Boolean(task)}
        onClick={task ? () => onTaskClick?.(task) : undefined}
        sx={{
          mx: 0.3,
          height: 20,
          fontSize: 11,
          fontWeight: 700,
          color: primary,
          bgcolor: "#EEF1FF",
          verticalAlign: "baseline",
        }}
      />,
    );
  }

  return (
    <Typography
      component="div"
      sx={{
        fontSize: 13.5,
        lineHeight: 1.7,
        whiteSpace: "pre-wrap",
        overflowWrap: "anywhere",
      }}
    >
      {nodes}
    </Typography>
  );
}

// The document chunks the answer was based on (only the cited ones).
function SourceList({ sources = [] }) {
  const cited = sources.filter((source) => source.cited);
  if (cited.length === 0) return null;

  return (
    <Stack spacing={0.75} sx={{ mt: 1.25 }}>
      <Typography sx={{ fontSize: 11, fontWeight: 700, color: "#7A8499" }}>
        From your documents
      </Typography>
      {cited.map((source) => (
        <Box
          key={source.number}
          sx={{
            p: 1,
            borderRadius: "8px",
            bgcolor: "#FFFFFF",
            border: "1px solid #E6EAF1",
          }}
        >
          <Typography sx={{ fontSize: 11.5, fontWeight: 700, color: "#0E7C66" }}>
            [{source.number}] {source.document_title}
            {source.page ? ` · page ${source.page}` : ""}
          </Typography>
          <Typography
            sx={{
              mt: 0.25,
              fontSize: 11.5,
              color: "#7A8499",
              display: "-webkit-box",
              WebkitLineClamp: 3,
              WebkitBoxOrient: "vertical",
              overflow: "hidden",
            }}
          >
            {source.content}
          </Typography>
        </Box>
      ))}
    </Stack>
  );
}

function AiAssistant({ open, onClose, tasks = [], onTaskClick }) {
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [streaming, setStreaming] = useState(false);
  const [error, setError] = useState("");
  const [health, setHealth] = useState(null);

  const abortRef = useRef(null);
  const bottomRef = useRef(null);

  const tasksById = new Map(tasks.map((task) => [task.id, task]));

  // Check the local LLM every time the panel opens.
  useEffect(() => {
    if (!open) return;
    getAiHealth()
      .then(setHealth)
      .catch(() => setHealth({ ollama_running: false, backend_down: true }));
  }, [open]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages]);

  const addMessage = (message) =>
    setMessages((previous) => [...previous, message]);

  const updateLastMessage = (updater) =>
    setMessages((previous) => {
      const next = [...previous];
      next[next.length - 1] = updater(next[next.length - 1]);
      return next;
    });

  const askQuestion = async (question) => {
    const text = question.trim();
    if (!text || busy) return;

    // Only finished messages are sent back as history.
    const history = messages
      .filter((m) => m.content && !m.error)
      .map(({ role, content }) => ({ role, content }));

    setError("");
    setInput("");
    setBusy(true);
    addMessage({ role: "user", content: text });
    addMessage({ role: "assistant", content: "", pending: true });

    const controller = new AbortController();
    abortRef.current = controller;
    setStreaming(true);

    try {
      await streamChatWithTasks(text, history, {
        signal: controller.signal,
        onChunk: (chunk) =>
          updateLastMessage((m) => ({
            ...m,
            pending: false,
            content: m.content + chunk,
          })),
        onDone: ({ sources }) =>
          updateLastMessage((m) => ({ ...m, sources })),
      });
      updateLastMessage((m) => ({ ...m, pending: false }));
    } catch (err) {
      if (err.name === "AbortError") {
        updateLastMessage((m) => ({
          ...m,
          pending: false,
          content: m.content || "(stopped)",
        }));
      } else {
        setMessages((previous) => previous.slice(0, -1));
        setError(getErrorMessage(err, "The AI assistant failed to respond."));
      }
    } finally {
      abortRef.current = null;
      setStreaming(false);
      setBusy(false);
    }
  };

  const runReport = async (label, kind) => {
    if (busy) return;

    setError("");
    setBusy(true);
    addMessage({ role: "user", content: label });
    addMessage({ role: "assistant", content: "", pending: true });

    try {
      const content =
        kind === "summary"
          ? (await getTaskSummary()).summary
          : (await getPrioritizedPlan()).plan;
      updateLastMessage((m) => ({ ...m, pending: false, content }));
    } catch (err) {
      setMessages((previous) => previous.slice(0, -1));
      setError(getErrorMessage(err, "The AI assistant failed to respond."));
    } finally {
      setBusy(false);
    }
  };

  const handleQuickAction = (action) =>
    action.kind === "chat"
      ? askQuestion(action.label)
      : runReport(action.label, action.kind);

  const handleSubmit = (event) => {
    event.preventDefault();
    askQuestion(input);
  };

  const handleKeyDown = (event) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      askQuestion(input);
    }
  };

  const handleClear = () => {
    abortRef.current?.abort();
    setMessages([]);
    setError("");
  };

  let statusText = "Checking local AI...";
  let statusColor = "#8490A8";
  if (health?.backend_down) {
    statusText = "Backend not reachable";
    statusColor = "#D04B4B";
  } else if (health && !health.ollama_running) {
    statusText = "Ollama is not running";
    statusColor = "#D04B4B";
  } else if (health && !health.model_installed) {
    statusText = `Model ${health.model} not installed`;
    statusColor = "#D97706";
  } else if (health) {
    statusText = `Local AI · ${health.model}`;
    statusColor = "#16A36A";
  }

  return (
    <Drawer
      anchor="right"
      open={open}
      onClose={onClose}
      keepMounted
      PaperProps={{
        sx: {
          width: { xs: "100%", sm: 440 },
          display: "flex",
          flexDirection: "column",
          bgcolor: "#FFFFFF",
        },
      }}
    >
      {/* Header */}
      <Stack
        direction="row"
        alignItems="center"
        spacing={1.5}
        sx={{
          px: 2.5,
          py: 2,
          borderBottom: "1px solid #EDF0F6",
          bgcolor: "#FAFBFF",
        }}
      >
        <Box
          sx={{
            width: 40,
            height: 40,
            display: "grid",
            placeItems: "center",
            borderRadius: "12px",
            color: "#FFFFFF",
            background: "linear-gradient(145deg, #8075FF 0%, #5846E8 100%)",
          }}
        >
          <AutoAwesomeRoundedIcon fontSize="small" />
        </Box>

        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography sx={{ fontSize: 16, fontWeight: 750, color: "#202B45" }}>
            SmartTask Assistant
          </Typography>
          <Stack direction="row" alignItems="center" spacing={0.75}>
            <Box
              sx={{ width: 7, height: 7, borderRadius: "50%", bgcolor: statusColor }}
            />
            <Typography sx={{ fontSize: 11.5, color: "#7A8499" }} noWrap>
              {statusText}
            </Typography>
          </Stack>
        </Box>

        <Tooltip title="Clear conversation">
          <span>
            <IconButton
              size="small"
              onClick={handleClear}
              disabled={messages.length === 0}
            >
              <DeleteSweepOutlinedIcon fontSize="small" />
            </IconButton>
          </span>
        </Tooltip>
        <IconButton size="small" onClick={onClose} aria-label="Close assistant">
          <CloseRoundedIcon fontSize="small" />
        </IconButton>
      </Stack>

      {/* Messages */}
      <Box sx={{ flex: 1, overflowY: "auto", px: 2.5, py: 2 }}>
        {messages.length === 0 && (
          <Box sx={{ textAlign: "center", mt: 4, mb: 3 }}>
            <Typography sx={{ fontSize: 15, fontWeight: 700, color: "#26334D" }}>
              Ask about your tasks or documents
            </Typography>
            <Typography sx={{ mt: 0.75, fontSize: 12.5, color: "#7A8499" }}>
              Answers come from your task list and the most relevant parts
              of the documents you added, using the AI running on this
              computer.
            </Typography>
          </Box>
        )}

        <Stack spacing={1.5}>
          {messages.map((message, index) => {
            const isUser = message.role === "user";
            return (
              <Box
                key={index}
                sx={{
                  alignSelf: isUser ? "flex-end" : "flex-start",
                  maxWidth: "88%",
                  px: 1.75,
                  py: 1.25,
                  borderRadius: isUser
                    ? "14px 14px 4px 14px"
                    : "14px 14px 14px 4px",
                  bgcolor: isUser ? primary : "#F4F6FB",
                  color: isUser ? "#FFFFFF" : "#26334D",
                }}
              >
                {message.pending ? (
                  <Stack direction="row" spacing={1} alignItems="center">
                    <CircularProgress size={14} sx={{ color: primary }} />
                    <Typography sx={{ fontSize: 12.5, color: "#7A8499" }}>
                      Thinking...
                    </Typography>
                  </Stack>
                ) : isUser ? (
                  <Typography sx={{ fontSize: 13.5, whiteSpace: "pre-wrap" }}>
                    {message.content}
                  </Typography>
                ) : (
                  <>
                    <MessageText
                      text={message.content}
                      tasksById={tasksById}
                      onTaskClick={onTaskClick}
                    />
                    <SourceList sources={message.sources} />
                  </>
                )}
              </Box>
            );
          })}
        </Stack>
        <div ref={bottomRef} />
      </Box>

      {/* Footer: errors, quick actions, input */}
      <Box sx={{ px: 2.5, pt: 1.5, pb: 2, borderTop: "1px solid #EDF0F6" }}>
        {error && (
          <Alert
            severity="error"
            onClose={() => setError("")}
            sx={{ mb: 1.5, borderRadius: "10px", fontSize: 12.5 }}
          >
            {error}
          </Alert>
        )}

        <Stack direction="row" flexWrap="wrap" useFlexGap gap={0.75} sx={{ mb: 1.5 }}>
          {quickActions.map((action) => (
            <Chip
              key={action.label}
              label={action.label}
              size="small"
              onClick={() => handleQuickAction(action)}
              disabled={busy}
              sx={{
                fontSize: 11.5,
                fontWeight: 600,
                color: primary,
                bgcolor: "#F2F0FF",
                border: "1px solid #E5E0FF",
                "&:hover": { bgcolor: "#E7E3FF" },
              }}
            />
          ))}
        </Stack>

        <Stack
          component="form"
          onSubmit={handleSubmit}
          direction="row"
          spacing={1}
          alignItems="flex-end"
        >
          <TextField
            fullWidth
            multiline
            maxRows={4}
            size="small"
            placeholder="Ask about your tasks or documents..."
            value={input}
            onChange={(event) => setInput(event.target.value)}
            onKeyDown={handleKeyDown}
            disabled={busy}
            inputProps={{ maxLength: 2000 }}
            sx={{
              "& .MuiOutlinedInput-root": {
                borderRadius: "12px",
                fontSize: 13.5,
              },
            }}
          />
          {streaming ? (
            <Tooltip title="Stop">
              <IconButton
                onClick={() => abortRef.current?.abort()}
                sx={{ bgcolor: "#FFF0F0", color: "#D04B4B" }}
              >
                <StopRoundedIcon />
              </IconButton>
            </Tooltip>
          ) : (
            <IconButton
              type="submit"
              disabled={busy || !input.trim()}
              aria-label="Send"
              sx={{
                bgcolor: primary,
                color: "#FFFFFF",
                "&:hover": { bgcolor: "#4938D2" },
                "&.Mui-disabled": { bgcolor: "#C9D0E9", color: "#FFFFFF" },
              }}
            >
              <SendRoundedIcon fontSize="small" />
            </IconButton>
          )}
        </Stack>
      </Box>
    </Drawer>
  );
}

export default AiAssistant;
