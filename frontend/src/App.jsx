import { useEffect, useMemo, useRef, useState } from "react";
import { submitVisaReview, submitSopAnalyze, submitSopEnhance, visaChatStream } from "./api";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import "./styles.css";

function clamp(n, min, max) {
  return Math.max(min, Math.min(max, n));
}

/* ---------- UI helpers ---------- */
function Badge({ type, children }) {
  return <span className={`badge badge-${type}`}>{children}</span>;
}

function Card({ title, right, children }) {
  return (
    <div className="card">
      <div className="card-header">
        <h3>{title}</h3>
        {right ? <div className="card-right">{right}</div> : null}
      </div>
      <div className="card-body">{children}</div>
    </div>
  );
}

function KpiPill({ label, value, tone = "brand" }) {
  return (
    <div className={`kpi-pill kpi-pill-${tone}`}>
      <div className="kpi-label">{label}</div>
      <div className="kpi-value">{value}</div>
    </div>
  );
}

function ThemeToggle({ theme, setTheme }) {
  const isDark = theme !== "light";
  return (
    <button
      className="theme-toggle"
      onClick={() => setTheme(isDark ? "light" : "dark")}
      aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
      title={isDark ? "Light mode" : "Dark mode"}
      type="button"
    >
      <span className="theme-toggle-icon" aria-hidden="true">
        {isDark ? "☾" : "☀"}
      </span>
      <span className="theme-toggle-text">{isDark ? "Dark" : "Light"}</span>
    </button>
  );
}

function normalizeAssistantOutput(text) {
  if (typeof text !== "string") return text;

  return text
    // ── per-line passes (don't touch newlines) ──────────────────────────────
    .split("\n")
    .map((line) =>
      line
        // collapse 2+ spaces down to one
        .replace(/ {2,}/g, " ")
        // fix spaced bold/italic markers: ** word ** → **word**  |  _ word _ → _word_
        .replace(/\*\*\s+([^*]+?)\s+\*\*/g, "**$1**")
        .replace(/_\s+([^_]+?)\s+_/g, "_$1_")
        // fix numbered list markers with a rogue space:  "1 ." → "1."
        .replace(/^(\s*)(\d+)\s+\.\s+/g, "$1$2. ")
        // fix list hyphens with extra leading space:  "  -  item" → "- item"
        .replace(/^(\s*)- {2,}/g, "$1- ")
        // trim trailing space
        .trimEnd()
    )
    .join("\n")
    // ── whole-string artifact fixes ─────────────────────────────────────────
    .replace(/\bCo\s+E\b/g, "CoE")
    .replace(/\bIm\s+mi\b/g, "Immi")
    .replace(/\bOver\s+se\s+as\b/g, "Overseas");
}

function VisaChatWidget() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState([
    {
      id: "seed",
      role: "assistant",
      content:
        "Ask me anything about the Australian Student Visa (Subclass 500). What do you want to know?",
    },
  ]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const abortRef = useRef(null);
  const inputRef = useRef(null);
  const listRef = useRef(null);
  const stickToBottomRef = useRef(true);

  function scrollToBottom() {
    const el = listRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }

  function isNearBottom(el, thresholdPx = 64) {
    if (!el) return true;
    const remaining = el.scrollHeight - el.scrollTop - el.clientHeight;
    return remaining <= thresholdPx;
  }

  useEffect(() => {
    if (!open) return;
    const el = listRef.current;
    if (!el) return;
    if (stickToBottomRef.current) scrollToBottom();
  }, [open, messages]);

  useEffect(() => {
    if (!open) return;
    const el = listRef.current;
    if (!el) return;

    const onScroll = () => {
      stickToBottomRef.current = isNearBottom(el);
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    // Initialize stickiness based on current position
    stickToBottomRef.current = isNearBottom(el);
    return () => el.removeEventListener("scroll", onScroll);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    // focus after the panel is painted
    const t = setTimeout(() => inputRef.current?.focus?.(), 0);
    return () => clearTimeout(t);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e) => {
      if (e.key === "Escape") closeChat();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const el = inputRef.current;
    if (!el) return;
    // Auto-resize textarea to fit content (up to a cap via CSS).
    try {
      el.style.height = "0px";
      el.style.height = `${el.scrollHeight}px`;
    } catch {
      // ignore
    }
  }, [open, input]);

  function closeChat() {
    try {
      abortRef.current?.abort?.();
    } catch {
      // ignore
    }
    setSending(false);
    setOpen(false);
  }

  async function onSend(e) {
    e?.preventDefault?.();
    const text = input.trim();
    if (!text || sending) return;

    setInput("");
    const assistantId = `${Date.now()}-${Math.random().toString(16).slice(2)}`;

    // User explicitly sent a new message; keep the view pinned.
    stickToBottomRef.current = true;

    // Abort any in-flight stream
    try {
      abortRef.current?.abort?.();
    } catch {
      // ignore
    }
    abortRef.current = new AbortController();

    setMessages((prev) => [
      ...prev,
      { id: `${assistantId}-user`, role: "user", content: text },
      { id: assistantId, role: "assistant", content: "Thinking…", type: "thinking" },
    ]);
    try {
      setSending(true);
      await visaChatStream(text, {
        signal: abortRef.current.signal,
        onDelta: (delta) => {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantId
                ? {
                    ...m,
                    content: m.content === "Thinking…" ? delta : (m.content || "") + delta,
                    type: m.type === "thinking" ? undefined : m.type,
                  }
                : m
            )
          );
        },
      });
    } catch (err) {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantId
            ? {
                ...m,
                content: err?.message || "Sorry — I couldn't answer that right now.",
                type: "error",
              }
            : m
        )
      );
    } finally {
      setSending(false);
    }
  }

  return (
    <>
      {open ? (
        <div className="chat-panel" role="dialog" aria-label="Australian student visa chat">
          <div className="chat-header">
            <div className="chat-title">Student Visa Chat</div>
            <button className="chat-close" onClick={closeChat} aria-label="Close chat">
              ×
            </button>
          </div>

          <div className="chat-messages" ref={listRef} aria-live="polite" aria-relevant="additions text">
            {messages.map((m, idx) => (
              <div
                key={m.id || idx}
                className={`chat-row ${m.role === "user" ? "chat-row-user" : "chat-row-assistant"}`}
              >
                <div
                  className={`chat-bubble ${
                    m.role === "user" ? "chat-bubble-user" : "chat-bubble-assistant"
                  } ${m.type === "error" ? "chat-bubble-error" : ""} ${
                    m.type === "thinking" ? "chat-bubble-thinking" : ""
                  }`}
                >
                  {m.role === "assistant" ? (
                    <div className="md">
                      <ReactMarkdown remarkPlugins={[remarkGfm]}>
                        {normalizeAssistantOutput(m.content)}
                      </ReactMarkdown>
                    </div>
                  ) : (
                    m.content
                  )}
                </div>
              </div>
            ))}
          </div>

          <form className="chat-inputRow" onSubmit={onSend}>
            <textarea
              className="chat-input chat-textarea"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  onSend(e);
                }
              }}
              placeholder="Type your question… (Enter to send, Shift+Enter for a new line)"
              disabled={sending}
              ref={inputRef}
              rows={1}
            />
            <button className="chat-send" type="submit" disabled={!input.trim() || sending}>
              Send
            </button>
          </form>
        </div>
      ) : null}

      <button
        className="chat-fab"
        onClick={() => (open ? closeChat() : setOpen(true))}
        aria-label={open ? "Close student visa chat" : "Open student visa chat"}
      >
        {open ? "×" : "Chat"}
      </button>
    </>
  );
}

function JsonBlock({ data }) {
  return <pre className="json">{JSON.stringify(data, null, 2)}</pre>;
}

function riskBadgeType(risk) {
  if (!risk) return "neutral";
  const r = String(risk).toLowerCase();
  if (r === "low") return "ok";
  if (r === "medium") return "warn";
  if (r === "high") return "bad";
  return "neutral";
}

function statusBadgeType(status) {
  if (!status) return "neutral";
  const s = String(status).toUpperCase();
  if (s === "PASS") return "ok";
  if (s === "WARN") return "warn";
  if (s === "FAIL") return "bad";
  return "neutral";
}

function scoreToBadge(score) {
  const n = Number(score || 0);
  if (n >= 75) return "ok";
  if (n >= 55) return "warn";
  return "bad";
}

function FileField({ label, onChange, optional }) {
  return (
    <div className="field">
      <div className="field-left">
        <div className="field-label">{label}</div>
        <div className="field-hint">{optional ? "optional" : "required"}</div>
      </div>
      <input
        className="file"
        type="file"
        accept=".pdf,.png,.jpg,.jpeg,.webp,.bmp,.txt,.doc,.docx"
        onChange={(e) => onChange(e.target.files?.[0] || null)}
      />
    </div>
  );
}

const CAT_ICONS = {
  Clarity: "🔍", Tone: "🎵", Structure: "🏗️",
  Conciseness: "✂️", Grammar: "📝", Opening: "🚀", Closing: "🏁",
};

function DropzoneField({ label, file, onChange }) {
  const [dragOver, setDragOver] = useState(false);
  const inputRef = useRef(null);

  function onDrop(e) {
    e.preventDefault();
    setDragOver(false);
    const f = e.dataTransfer.files?.[0];
    if (f) onChange(f);
  }

  return (
    <div
      className={`dropzone${dragOver ? " dropzone-active" : ""}${file ? " dropzone-has-file" : ""}`}
      onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
      onDragLeave={() => setDragOver(false)}
      onDrop={onDrop}
      onClick={() => inputRef.current?.click()}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => e.key === "Enter" && inputRef.current?.click()}
    >
      <input
        ref={inputRef}
        type="file"
        accept=".pdf,.png,.jpg,.jpeg,.webp,.bmp,.txt,.doc,.docx"
        onChange={(e) => { onChange(e.target.files?.[0] || null); }}
        style={{ display: "none" }}
      />
      <div className="dropzone-icon">{file ? "📄" : "📁"}</div>
      {file ? (
        <>
          <div className="dropzone-label">{file.name}</div>
          <div className="dropzone-sub">
            {(file.size / 1024).toFixed(1)} KB · Click to change
          </div>
        </>
      ) : (
        <>
          <div className="dropzone-label">Drop your {label} here</div>
          <div className="dropzone-sub">or click to browse · PDF, DOCX, TXT, PNG, JPG</div>
        </>
      )}
    </div>
  );
}

function Progress({ value }) {
  const v = Math.max(0, Math.min(100, Number(value || 0)));
  return (
    <div className="progress">
      <div className="progress-bar" style={{ width: `${v}%` }} />
    </div>
  );
}

/* ---------- SOP Enhancer helpers ---------- */

const FOCUS_OPTIONS = [
  { value: "all",         label: "All Improvements" },
  { value: "clarity",     label: "Clarity" },
  { value: "tone",        label: "Tone" },
  { value: "structure",   label: "Structure" },
  { value: "conciseness", label: "Concise" },
  { value: "grammar",     label: "Grammar" },
];

const CATEGORY_BADGE = {
  Clarity: "ok", Tone: "warn", Structure: "neutral",
  Conciseness: "bad", Grammar: "neutral", Opening: "ok", Closing: "warn",
};

/**
 * Build a preview by starting from enhanced_full and reverting dismissed suggestions.
 * Works by finding the `suggested` substring and replacing it back with `original`.
 */
function buildPreviewText(enhancedFull, suggestions, dismissed) {
  if (!enhancedFull) return "";
  let text = enhancedFull;
  // Apply reverts from the end of the text to preserve earlier indices
  const reverts = [...suggestions]
    .filter(s => dismissed.has(s.id))
    .map(s => ({ ...s, idx: text.indexOf(s.suggested) }))
    .filter(s => s.idx >= 0)
    .sort((a, b) => b.idx - a.idx);
  for (const s of reverts) {
    text = text.slice(0, s.idx) + s.original + text.slice(s.idx + s.suggested.length);
  }
  return text;
}

function DiffCard({ s, state, onAccept, onDismiss }) {
  const icon = CAT_ICONS[s.category] || "💡";
  return (
    <div className={`diff-card diff-card-${state} diff-card-cat-${s.category}`}>
      <div className="diff-card-header">
        <span className="diff-cat-icon">{icon}</span>
        <Badge type={CATEGORY_BADGE[s.category] || "neutral"}>{s.category}</Badge>
        <span className="diff-reason">{s.reason}</span>
        <div className="diff-actions">
          {state === "pending" && (
            <>
              <button className="diff-btn diff-accept" onClick={onAccept} title="Accept this suggestion">
                <span>✓</span> Accept
              </button>
              <button className="diff-btn diff-dismiss" onClick={onDismiss} title="Dismiss this suggestion">
                <span>✕</span> Dismiss
              </button>
            </>
          )}
          {state === "accepted" && (
            <span className="diff-tag diff-tag-accepted" onClick={onDismiss} title="Click to undo">
              ✓ Accepted
            </span>
          )}
          {state === "dismissed" && (
            <span className="diff-tag diff-tag-dismissed" onClick={onAccept} title="Click to restore">
              ✕ Dismissed
            </span>
          )}
        </div>
      </div>
      <div className="diff-body">
        <div className="diff-old">
          <span className="diff-label"><span className="diff-label-dot diff-dot-old" />Before</span>
          <p className="diff-text">{s.original}</p>
        </div>
        <div className="diff-arrow">→</div>
        <div className="diff-new">
          <span className="diff-label"><span className="diff-label-dot diff-dot-new" />After</span>
          <p className="diff-text">{s.suggested}</p>
        </div>
      </div>
    </div>
  );
}

function SuggestionsOverlay({
  result, accepted, dismissed,
  onAccept, onDismiss, onAcceptAll, onDismissAll,
  onClose,
}) {
  const total    = result?.suggestions?.length ?? 0;
  const accCount = accepted.size;
  const disCount = dismissed.size;
  const pending  = total - accCount - disCount;
  const accPct   = total ? Math.round((accCount / total) * 100) : 0;
  const disPct   = total ? Math.round((disCount / total) * 100) : 0;

  // Close on Escape key
  useEffect(() => {
    function onKey(e) { if (e.key === "Escape") onClose(); }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  // Prevent body scroll while open
  useEffect(() => {
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = ""; };
  }, []);

  return (
    <div className="overlay-backdrop" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="overlay-panel" role="dialog" aria-modal="true" aria-label="Suggestions">

        {/* Header */}
        <div className="overlay-header">
          <div>
            <div className="overlay-title">Suggestions</div>
            <div className="overlay-chips">
              <span className="overlay-chip overlay-chip-neutral">{total} Total</span>
              <span className="overlay-chip overlay-chip-ok">{accCount} Accepted</span>
              {pending > 0 && <span className="overlay-chip overlay-chip-warn">{pending} Pending</span>}
              {disCount > 0 && <span className="overlay-chip overlay-chip-bad">{disCount} Dismissed</span>}
            </div>
          </div>
          <button className="overlay-close" onClick={onClose} aria-label="Close">×</button>
        </div>

        {/* Progress bar */}
        <div className="overlay-progress-track">
          <div className="enh-progress-accepted" style={{ width: `${accPct}%` }} />
          <div className="enh-progress-dismissed" style={{ left: `${accPct}%`, width: `${disPct}%` }} />
        </div>

        {/* Summary */}
        <div className="overlay-summary">{result.summary}</div>

        {/* Bulk actions */}
        <div className="overlay-bulk">
          <button className="overlay-bulk-btn overlay-bulk-accept" onClick={onAcceptAll}>✓ Accept all</button>
          <button className="overlay-bulk-btn overlay-bulk-dismiss" onClick={onDismissAll}>✕ Dismiss all</button>
        </div>

        {/* Scrollable diff list */}
        <div className="overlay-body">
          <div className="diff-list">
            {result.suggestions.map(s => (
              <DiffCard
                key={s.id} s={s}
                state={accepted.has(s.id) ? "accepted" : dismissed.has(s.id) ? "dismissed" : "pending"}
                onAccept={() => onAccept(s.id)}
                onDismiss={() => onDismiss(s.id)}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function SopEnhancePage({
  sopFile, setSopFile,
  focus, setFocus,
  loading, error, result,
  accepted, dismissed,
  onAccept, onDismiss, onAcceptAll, onDismissAll,
  onEnhance,
}) {
  const [showOverlay, setShowOverlay] = useState(false);

  const previewText = result
    ? buildPreviewText(result.enhanced_full, result.suggestions, dismissed)
    : "";

  const wordCount = previewText
    ? previewText.trim().split(/\s+/).filter(Boolean).length
    : 0;

  function exportTxt() {
    const blob = new Blob([previewText], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = "enhanced_sop.txt"; a.click();
    URL.revokeObjectURL(url);
  }

  const total    = result?.suggestions?.length ?? 0;
  const accCount = accepted.size;
  const disCount = dismissed.size;
  const pending  = total - accCount - disCount;
  const accPct   = total ? Math.round((accCount / total) * 100) : 0;

  return (
    <>
      <div className={result ? "enh-root-2col" : "enh-root-single"}>

        {/* ── Left: form card ────────────────────────── */}
        <Card title="SOP Enhancer">
          <div className="form">
            <DropzoneField label="SOP document" file={sopFile} onChange={setSopFile} />

            <div className="focus-section">
              <div className="focus-section-label">Enhancement Focus</div>
              <div className="focus-pills">
                {FOCUS_OPTIONS.map(opt => (
                  <button
                    key={opt.value}
                    className={`focus-pill${focus === opt.value ? " focus-pill-active" : ""}`}
                    onClick={() => setFocus(opt.value)}
                  >{opt.label}</button>
                ))}
              </div>
            </div>

            <button className="btn btn-enhance" onClick={onEnhance} disabled={!sopFile || loading}>
              {loading ? (
                <span className="btn-loading">
                  <span className="btn-spinner" /> Enhancing…
                </span>
              ) : "✨ Enhance with AI"}
            </button>
            {error ? <div className="error">{error}</div> : null}

            {/* Suggestions trigger banner */}
            {result && (
              <div className="enh-suggestion-banner">
                <div className="enh-banner-left">
                  <div className="enh-banner-progress-track">
                    <div className="enh-progress-accepted" style={{ width: `${accPct}%` }} />
                  </div>
                  <div className="enh-banner-info">
                    <span className="enh-banner-stat enh-banner-stat-ok">{accCount} accepted</span>
                    {pending > 0 && <span className="enh-banner-stat enh-banner-stat-warn">{pending} pending</span>}
                    {disCount > 0 && <span className="enh-banner-stat enh-banner-stat-bad">{disCount} dismissed</span>}
                  </div>
                </div>
                <button
                  className="enh-review-btn"
                  onClick={() => setShowOverlay(true)}
                >
                  Review {total} suggestions →
                </button>
              </div>
            )}
          </div>
        </Card>

        {/* ── Right: live preview ─────────────────────── */}
        {result && (
          <Card
            title="Live Preview"
            right={
              <button className="export-btn" onClick={exportTxt}>↓ Export .txt</button>
            }
          >
            <p className="enh-preview-hint">
              {disCount > 0
                ? `Showing version with ${disCount} suggestion(s) reverted — click to restore in the suggestions panel.`
                : "Showing fully enhanced version — open suggestions to review changes."}
            </p>
            <pre className="enh-preview">{previewText}</pre>
            <div className="enh-wordcount">{wordCount.toLocaleString()} words</div>
          </Card>
        )}
      </div>

      {/* ── Suggestions overlay ──────────────────────── */}
      {showOverlay && result && (
        <SuggestionsOverlay
          result={result}
          accepted={accepted}
          dismissed={dismissed}
          onAccept={onAccept}
          onDismiss={onDismiss}
          onAcceptAll={onAcceptAll}
          onDismissAll={onDismissAll}
          onClose={() => setShowOverlay(false)}
        />
      )}
    </>
  );
}

/* ---------- Pages ---------- */
function VisaPage({
  files,
  setFiles,
  loading,
  error,
  result,
  onAnalyzeVisa,
}) {
  const canSubmitVisa = useMemo(() => {
    return (
      files.transcript &&
      files.bank_statement &&
      files.english_proficiency_test &&
      files.coe &&
      !loading
    );
  }, [files, loading]);

  function onFileChange(key, file) {
    setFiles((prev) => ({ ...prev, [key]: file }));
  }

  const approvalProbability = result?.overall_score != null
    ? clamp(Math.round(Number(result.overall_score) || 0), 0, 100)
    : null;

  return (
    <div className="grid">
      <Card title="Visa Analyzer">
        <div className="form">
          <FileField label="Transcript" onChange={(f) => onFileChange("transcript", f)} />
          <FileField label="Bank Statement" onChange={(f) => onFileChange("bank_statement", f)} />
          <FileField label="English Test" onChange={(f) => onFileChange("english_proficiency_test", f)} />
          <FileField label="CoE" onChange={(f) => onFileChange("coe", f)} />

          <div style={{ borderTop: "1px solid var(--border)", marginTop: "0.5rem", paddingTop: "0.75rem" }}>
            <div style={{ fontSize: "0.75rem", fontWeight: 600, color: "var(--muted)", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: "0.5rem" }}>
              Government Documents (optional)
            </div>
            <FileField label="Passport" onChange={(f) => onFileChange("passport", f)} optional />
            <FileField label="Citizenship / National ID" onChange={(f) => onFileChange("citizenship", f)} optional />
          </div>

          <button className="btn" onClick={onAnalyzeVisa} disabled={!canSubmitVisa}>
            {loading ? "Analyzing..." : "Analyze Visa File Set"}
          </button>
          {error ? <div className="error">{error}</div> : null}
        </div>
      </Card>

      <Card
        title="Results"
        right={
          result ? (
            <div className="result-top">
              <KpiPill
                label="Approval prob. (est.)"
                value={approvalProbability == null ? "—" : `${approvalProbability}%`}
                tone={
                  approvalProbability == null
                    ? "brand"
                    : approvalProbability >= 75
                      ? "ok"
                      : approvalProbability >= 55
                        ? "warn"
                        : "bad"
                }
              />
              <Badge type={riskBadgeType(result.overall_risk)}>{result.overall_risk}</Badge>
              <span className="score">{Math.round(result.overall_score)} / 100</span>
            </div>
          ) : (
            <Badge type="neutral">Waiting</Badge>
          )
        }
      >
        {!result ? (
          <div className="empty">
            Upload documents and click <b>Analyze</b> to see results.
          </div>
        ) : (
          <div className="results">
            <Card title="Summary">
              <p className="p">{result.summary}</p>
              {Array.isArray(result.recommendations) && result.recommendations.length ? (
                <ul className="list">
                  {result.recommendations.map((x, i) => (
                    <li key={i}>{x}</li>
                  ))}
                </ul>
              ) : null}
            </Card>
            {Array.isArray(result.strengths) && result.strengths.length ? (
              <Card title="Strengths">
                <ul className="list">
                  {result.strengths.map((x, i) => (
                    <li key={i}>{x}</li>
                  ))}
                </ul>
              </Card>
            ) : null}

            {Array.isArray(result.weaknesses) && result.weaknesses.length ? (
              <Card title="Weaknesses">
                <ul className="list">
                  {result.weaknesses.map((x, i) => (
                    <li key={i}>{x}</li>
                  ))}
                </ul>
              </Card>
            ) : null}

            <div className="row2">
              <Card
                title="Rule Score"
                right={<span className="score">{Math.round(result.rules_result?.score ?? 0)} / 100</span>}
              >
                <Progress value={result.rules_result?.score ?? 0} />
                <div className="mini">
                  {(result.rules_result?.breakdown || []).map((it, idx) => (
                    <div className="mini-row" key={idx}>
                      <Badge type={statusBadgeType(it.status)}>{it.status}</Badge>
                      <div className="mini-text">
                        <div className="mini-title">{it.rule}</div>
                        {it.details ? <div className="mini-sub">{it.details}</div> : null}
                      </div>
                      <div className="mini-points">{it.points}</div>
                    </div>
                  ))}
                </div>
              </Card>

              <Card title="Consistency Checks">
                <div className="mini">
                  {(result.consistency_checks || []).map((c, idx) => (
                    <div className="mini-row" key={idx}>
                      <Badge type={statusBadgeType(c.status)}>{c.status}</Badge>
                      <div className="mini-text">
                        <div className="mini-title">{c.check}</div>
                        <div className="mini-sub">{c.details}</div>
                      </div>
                    </div>
                  ))}
                </div>
              </Card>
            </div>

            {/* Government document details */}
            {(result.document_overview || []).some(d => ["Passport", "Citizenship / Identity Document"].includes(d.type)) && (
              <Card title="Government Documents">
                <div className="mini">
                  {(result.document_overview || [])
                    .filter(d => ["Passport", "Citizenship / Identity Document"].includes(d.type))
                    .map((d, idx) => (
                      <div className="mini-row" key={idx}>
                        <Badge type="ok">{d.type === "Passport" ? "🛂" : "🪪"}</Badge>
                        <div className="mini-text">
                          <div className="mini-title">{d.type}</div>
                          <div className="mini-sub">{d.filename} &middot; {d.extracted_chars} chars extracted</div>
                        </div>
                      </div>
                    ))}
                </div>
              </Card>
            )}

            <details className="details">
              <summary>Debug JSON (for transparency)</summary>
              <JsonBlock data={result || {}} />
            </details>
          </div>
        )}
      </Card>
    </div>
  );
}

function SopPage({ sopFile, setSopFile, sopLoading, sopError, sopResult, onAnalyzeSop }) {
  return (
    <div className="grid">
      <Card title="SOP Analyzer">
        <div className="form">
          <FileField label="Upload SOP" onChange={(f) => setSopFile(f)} />
          <button className="btn" onClick={onAnalyzeSop} disabled={!sopFile || sopLoading}>
            {sopLoading ? "Analyzing SOP..." : "Analyze SOP"}
          </button>
          {sopError ? <div className="error">{sopError}</div> : null}
        </div>
      </Card>

      <Card
        title="SOP Results"
        right={
          sopResult ? (
            <span className="score">{Math.round(sopResult.overall_score)} / 100</span>
          ) : (
            <Badge type="neutral">Waiting</Badge>
          )
        }
      >
        {!sopResult ? (
          <div className="empty">
            Upload SOP and click <b>Analyze SOP</b>.
          </div>
        ) : (
          <div className="results">
            <Card title="Summary">
              <p className="p">{sopResult.summary}</p>
            </Card>

            <Card title="Dimensions">
              <div className="mini">
                {(sopResult.dimensions || []).map((d, idx) => (
                  <div className="mini-row" key={idx}>
                    <Badge type={scoreToBadge(d.score)}>{Math.round(d.score)}</Badge>
                    <div className="mini-text">
                      <div className="mini-title">{d.name}</div>
                      <div className="mini-sub">{d.feedback}</div>
                    </div>
                  </div>
                ))}
              </div>
            </Card>

            {(sopResult.strengths || []).length ? (
              <Card title="Strengths">
                <ul className="list">
                  {sopResult.strengths.map((s, i) => (
                    <li key={i}>{s}</li>
                  ))}
                </ul>
              </Card>
            ) : null}

            {(sopResult.weaknesses || []).length ? (
              <Card title="Weaknesses">
                <ul className="list">
                  {sopResult.weaknesses.map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              </Card>
            ) : null}

            {(sopResult.improvements || []).length ? (
              <Card title="Improvements">
                <ul className="list">
                  {sopResult.improvements.map((x, i) => (
                    <li key={i}>{x}</li>
                  ))}
                </ul>
              </Card>
            ) : null}

            <details className="details">
              <summary>SOP Raw JSON</summary>
              <JsonBlock data={sopResult} />
            </details>
          </div>
        )}
      </Card>
    </div>
  );
}

/* ---------- App ---------- */
export default function App() {
  const [activeTab, setActiveTab] = useState("visa"); // "visa" | "sop"

  const [theme, setTheme] = useState(() => {
    try {
      return localStorage.getItem("aryan-theme") || "dark";
    } catch {
      return "dark";
    }
  });

  const [files, setFiles] = useState({
    transcript: null,
    bank_statement: null,
    english_proficiency_test: null,
    coe: null,
    passport: null,
    citizenship: null,
  });

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);

  const [sopFile, setSopFile] = useState(null);
  const [sopLoading, setSopLoading] = useState(false);
  const [sopError, setSopError] = useState("");
  const [sopResult, setSopResult] = useState(null);

  /* ---- SOP Enhancer state ---- */
  const [sopEnhFile, setSopEnhFile]       = useState(null);
  const [enhFocus,   setEnhFocus]         = useState("all");
  const [enhLoading, setEnhLoading]       = useState(false);
  const [enhError,   setEnhError]         = useState("");
  const [enhResult,  setEnhResult]        = useState(null);
  const [enhAccepted, setEnhAccepted]     = useState(new Set());
  const [enhDismissed, setEnhDismissed]   = useState(new Set());

  useEffect(() => {
    // no-op: policy loading removed
  }, []);

  useEffect(() => {
    try {
      document.documentElement.dataset.theme = theme;
      document.documentElement.style.colorScheme = theme === "light" ? "light" : "dark";
      localStorage.setItem("aryan-theme", theme);
    } catch {
      // ignore
    }
  }, [theme]);

  async function handleAnalyzeVisa() {
    setError("");
    setResult(null);

    if (!files.transcript || !files.bank_statement || !files.english_proficiency_test || !files.coe) {
      setError("Please upload Transcript, Bank Statement, English Test, and CoE.");
      return;
    }

    try {
      setLoading(true);
      const data = await submitVisaReview({ files });
      setResult(data);
    } catch (e) {
      setError(e.message || "Visa analysis failed");
    } finally {
      setLoading(false);
    }
  }

  async function handleAnalyzeSop() {
    setSopError("");
    setSopResult(null);

    if (!sopFile) {
      setSopError("Please upload an SOP first.");
      return;
    }

    try {
      setSopLoading(true);
      const data = await submitSopAnalyze(sopFile);
      setSopResult(data);
    } catch (e) {
      setSopError(e.message || "SOP analysis failed");
    } finally {
      setSopLoading(false);
    }
  }

  async function handleEnhanceSop() {
    setEnhError("");
    setEnhResult(null);
    setEnhAccepted(new Set());
    setEnhDismissed(new Set());

    if (!sopEnhFile) {
      setEnhError("Please upload an SOP first.");
      return;
    }
    try {
      setEnhLoading(true);
      const data = await submitSopEnhance(sopEnhFile, enhFocus);
      setEnhResult(data);
      // Default: all suggestions accepted
      setEnhAccepted(new Set(data.suggestions.map(s => s.id)));
    } catch (e) {
      setEnhError(e.message || "SOP enhancement failed");
    } finally {
      setEnhLoading(false);
    }
  }

  function handleEnhAccept(id) {
    setEnhAccepted(prev => new Set([...prev, id]));
    setEnhDismissed(prev => { const s = new Set(prev); s.delete(id); return s; });
  }
  function handleEnhDismiss(id) {
    setEnhDismissed(prev => new Set([...prev, id]));
    setEnhAccepted(prev => { const s = new Set(prev); s.delete(id); return s; });
  }
  function handleEnhAcceptAll() {
    if (!enhResult) return;
    setEnhAccepted(new Set(enhResult.suggestions.map(s => s.id)));
    setEnhDismissed(new Set());
  }
  function handleEnhDismissAll() {
    if (!enhResult) return;
    setEnhDismissed(new Set(enhResult.suggestions.map(s => s.id)));
    setEnhAccepted(new Set());
  }

  return (
    <div className="page">
      <header className="header">
        <div className="brand">
          <div className="logo">AV</div>
          <div>
            <div className="title">Australia Visa Reviewer</div>
            <div className="subtitle">Australia Student Visa — Document + SOP Evaluation</div>
          </div>
        </div>

        <div className="header-right">
          <ThemeToggle theme={theme} setTheme={setTheme} />
          <a className="link" href="http://127.0.0.1:8000/docs" target="_blank" rel="noreferrer">
            API Docs
          </a>
        </div>
      </header>

      <div className="tabs container">
        <button
          className={`tab ${activeTab === "visa" ? "tab-active" : ""}`}
          onClick={() => setActiveTab("visa")}
        >
          Visa Analyzer
        </button>
        <button
          className={`tab ${activeTab === "sop" ? "tab-active" : ""}`}
          onClick={() => setActiveTab("sop")}
        >
          SOP Analyzer
        </button>
        <button
          className={`tab ${activeTab === "enhance" ? "tab-active" : ""}`}
          onClick={() => setActiveTab("enhance")}
        >
          SOP Enhancer
        </button>
      </div>

      <main className="container">
        {activeTab === "visa" ? (
          <VisaPage
            files={files}
            setFiles={setFiles}
            loading={loading}
            error={error}
            result={result}
            onAnalyzeVisa={handleAnalyzeVisa}
          />
        ) : activeTab === "sop" ? (
          <SopPage
            sopFile={sopFile}
            setSopFile={setSopFile}
            sopLoading={sopLoading}
            sopError={sopError}
            sopResult={sopResult}
            onAnalyzeSop={handleAnalyzeSop}
          />
        ) : (
          <SopEnhancePage
            sopFile={sopEnhFile}
            setSopFile={setSopEnhFile}
            focus={enhFocus}
            setFocus={setEnhFocus}
            loading={enhLoading}
            error={enhError}
            result={enhResult}
            accepted={enhAccepted}
            dismissed={enhDismissed}
            onAccept={handleEnhAccept}
            onDismiss={handleEnhDismiss}
            onAcceptAll={handleEnhAcceptAll}
            onDismissAll={handleEnhDismissAll}
            onEnhance={handleEnhanceSop}
          />
        )}
      </main>
      <VisaChatWidget />
    </div>
  );
}