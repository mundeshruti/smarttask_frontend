import { useCallback, useEffect, useRef, useState } from "react";

import {
  Alert,
  Box,
  Button,
  Chip,
  Collapse,
  Drawer,
  IconButton,
  LinearProgress,
  Stack,
  TextField,
  Typography,
} from "@mui/material";

import AutoAwesomeRoundedIcon from "@mui/icons-material/AutoAwesomeRounded";
import CloseRoundedIcon from "@mui/icons-material/CloseRounded";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutline";
import DescriptionOutlinedIcon from "@mui/icons-material/DescriptionOutlined";
import NotesRoundedIcon from "@mui/icons-material/NotesRounded";
import PictureAsPdfOutlinedIcon from "@mui/icons-material/PictureAsPdfOutlined";
import UploadFileRoundedIcon from "@mui/icons-material/UploadFileRounded";

import { getErrorMessage } from "../api/ai";
import { addDocument, deleteDocument, getDocuments } from "../api/documents";

const primary = "#5746E8";

/**
 * Knowledge base: add text or a document (PDF / .txt / .md). The backend
 * splits it into chunks and stores them with embeddings. Questions are asked
 * in the Ask AI panel, which answers from the most relevant chunks.
 */
function DocumentsPanel({ open, onClose, onOpenAssistant }) {
  const [documents, setDocuments] = useState([]);
  const [loadingDocs, setLoadingDocs] = useState(false);

  const [saving, setSaving] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [showTextForm, setShowTextForm] = useState(false);
  const [textTitle, setTextTitle] = useState("");
  const [textBody, setTextBody] = useState("");

  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const fileInputRef = useRef(null);

  const loadDocuments = useCallback(async () => {
    setLoadingDocs(true);
    try {
      setDocuments(await getDocuments());
    } catch (err) {
      setError(getErrorMessage(err, "Unable to load documents."));
    } finally {
      setLoadingDocs(false);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (open) loadDocuments();
  }, [open, loadDocuments]);

  const save = async (payload) => {
    setError("");
    setNotice("");
    setSaving(true);
    setUploadProgress(0);
    try {
      const doc = await addDocument(payload, setUploadProgress);
      setNotice(
        `"${doc.title}" saved as ${doc.chunk_count} chunk${doc.chunk_count === 1 ? "" : "s"}. You can now ask about it in Ask AI.`,
      );
      await loadDocuments();
      return true;
    } catch (err) {
      setError(getErrorMessage(err, "Unable to save."));
      return false;
    } finally {
      setSaving(false);
    }
  };

  const handleFileChange = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = ""; // allow choosing the same file again
    if (file) await save({ file });
  };

  const handleSaveText = async () => {
    if (!textBody.trim()) {
      setError("Please enter some text.");
      return;
    }
    const ok = await save({ text: textBody, title: textTitle });
    if (ok) {
      setTextTitle("");
      setTextBody("");
      setShowTextForm(false);
    }
  };

  const handleDelete = async (doc) => {
    if (!window.confirm(`Delete "${doc.title}"? Ask AI will no longer use it.`)) return;
    setError("");
    try {
      await deleteDocument(doc.id);
      await loadDocuments();
    } catch (err) {
      setError(getErrorMessage(err, "Unable to delete the document."));
    }
  };

  const showDeterminate = uploadProgress > 0 && uploadProgress < 100;

  return (
    <Drawer
      anchor="right"
      open={open}
      onClose={onClose}
      PaperProps={{
        sx: { width: { xs: "100%", sm: 440 }, display: "flex", flexDirection: "column" },
      }}
    >
      {/* Header */}
      <Stack
        direction="row"
        alignItems="center"
        spacing={1.5}
        sx={{ px: 2.5, py: 2, borderBottom: "1px solid #EDF0F6", bgcolor: "#FAFBFF" }}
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
          <DescriptionOutlinedIcon fontSize="small" />
        </Box>
        <Box sx={{ flex: 1 }}>
          <Typography sx={{ fontSize: 16, fontWeight: 750, color: "#202B45" }}>
            Documents
          </Typography>
          <Typography sx={{ fontSize: 11.5, color: "#7A8499" }}>
            Add text or files, then ask about them in Ask AI
          </Typography>
        </Box>
        <IconButton size="small" onClick={onClose} aria-label="Close documents">
          <CloseRoundedIcon fontSize="small" />
        </IconButton>
      </Stack>

      <Box sx={{ flex: 1, overflowY: "auto", px: 2.5, py: 2 }}>
        {/* Add */}
        <Stack direction="row" spacing={1}>
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.txt,.md,application/pdf,text/plain"
            hidden
            onChange={handleFileChange}
          />
          <Button
            size="small"
            variant="contained"
            startIcon={<UploadFileRoundedIcon />}
            disabled={saving}
            onClick={() => fileInputRef.current?.click()}
            sx={{ textTransform: "none", borderRadius: "9px", bgcolor: primary, boxShadow: "none" }}
          >
            Upload document
          </Button>
          <Button
            size="small"
            variant="outlined"
            startIcon={<NotesRoundedIcon />}
            disabled={saving}
            onClick={() => setShowTextForm((v) => !v)}
            sx={{ textTransform: "none", borderRadius: "9px", color: primary, borderColor: "#E0E5FF" }}
          >
            Add text
          </Button>
        </Stack>
        <Typography sx={{ mt: 0.75, fontSize: 11, color: "#8993A7" }}>
          PDF, .txt or .md, up to 20 MB. Scanned (image-only) PDFs are not supported.
        </Typography>

        <Collapse in={showTextForm}>
          <Stack spacing={1} sx={{ mt: 1.5 }}>
            <TextField
              size="small"
              label="Title (optional)"
              value={textTitle}
              onChange={(e) => setTextTitle(e.target.value)}
              inputProps={{ maxLength: 255 }}
            />
            <TextField
              size="small"
              label="Text"
              multiline
              minRows={5}
              maxRows={10}
              value={textBody}
              onChange={(e) => setTextBody(e.target.value)}
            />
            <Button
              size="small"
              variant="contained"
              disabled={saving}
              onClick={handleSaveText}
              sx={{ alignSelf: "flex-end", textTransform: "none", borderRadius: "9px", bgcolor: primary }}
            >
              Save text
            </Button>
          </Stack>
        </Collapse>

        {saving && (
          <Box sx={{ mt: 1.5 }}>
            <LinearProgress
              variant={showDeterminate ? "determinate" : "indeterminate"}
              value={uploadProgress}
            />
            <Typography sx={{ mt: 0.5, fontSize: 11.5, color: "#7A8499" }}>
              {showDeterminate
                ? `Uploading ${uploadProgress}%`
                : "Splitting into chunks and embedding..."}
            </Typography>
          </Box>
        )}

        {notice && (
          <Alert severity="success" onClose={() => setNotice("")} sx={{ mt: 1.5, fontSize: 12.5 }}>
            {notice}
          </Alert>
        )}
        {error && (
          <Alert severity="error" onClose={() => setError("")} sx={{ mt: 1.5, fontSize: 12.5 }}>
            {error}
          </Alert>
        )}

        {/* List */}
        <Typography sx={{ mt: 2.5, mb: 0.75, fontSize: 12, fontWeight: 700, color: "#47536B" }}>
          Saved ({documents.length})
        </Typography>

        {loadingDocs && documents.length === 0 && <LinearProgress sx={{ my: 1 }} />}
        {!loadingDocs && documents.length === 0 && (
          <Typography sx={{ py: 1, fontSize: 12, color: "#8993A7" }}>
            Nothing added yet.
          </Typography>
        )}

        <Stack spacing={0.5}>
          {documents.map((doc) => (
            <Stack
              key={doc.id}
              direction="row"
              alignItems="center"
              spacing={1}
              sx={{
                px: 1,
                py: 0.75,
                borderRadius: "10px",
                border: "1px solid #EEF1F6",
                "&:hover": { bgcolor: "#F7F8FC" },
              }}
            >
              {doc.source_type === "pdf" ? (
                <PictureAsPdfOutlinedIcon sx={{ fontSize: 19, color: "#D04B4B" }} />
              ) : (
                <NotesRoundedIcon sx={{ fontSize: 19, color: "#5266D9" }} />
              )}
              <Typography noWrap sx={{ flex: 1, fontSize: 12.5, color: "#26334D" }} title={doc.title}>
                {doc.title}
              </Typography>
              <Chip
                size="small"
                label={`${doc.chunk_count} chunk${doc.chunk_count === 1 ? "" : "s"}`}
                sx={{ height: 20, fontSize: 10.5, color: "#7A8499", bgcolor: "#F2F4F8" }}
              />
              <IconButton size="small" onClick={() => handleDelete(doc)} aria-label={`Delete ${doc.title}`}>
                <DeleteOutlineIcon sx={{ fontSize: 17, color: "#B04A4A" }} />
              </IconButton>
            </Stack>
          ))}
        </Stack>
      </Box>

      {/* Footer */}
      <Box sx={{ px: 2.5, py: 2, borderTop: "1px solid #EDF0F6" }}>
        <Button
          fullWidth
          variant="contained"
          startIcon={<AutoAwesomeRoundedIcon />}
          onClick={onOpenAssistant}
          disabled={documents.length === 0}
          sx={{ textTransform: "none", borderRadius: "10px", bgcolor: primary, boxShadow: "none" }}
        >
          Ask about these in Ask AI
        </Button>
      </Box>
    </Drawer>
  );
}

export default DocumentsPanel;
