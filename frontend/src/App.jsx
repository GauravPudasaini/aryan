import { useEffect, useRef, useState, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  ArrowRight,
  Sparkles,
  FileText,
  ShieldCheck,
  MessageCircle,
  X,
  Send,
  Loader2,
  Bot,
  RotateCcw,
} from "lucide-react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import Dashboard from "./Dashboard.jsx";
import { visaChatStream } from "./api";

export default function App() {
  const [dark, setDark] = useState(true);
  const [view, setView] = useState("landing"); // landing | dashboard

  // Chat widget state (shared across BOTH pages)
  const [chatOpen, setChatOpen] = useState(false);
  const [chatInput, setChatInput] = useState("");
  const [chatMessages, setChatMessages] = useState([
    {
      id: "seed",
      role: "assistant",
      content: "Hi! Ask me anything about your Aussie Student Visa docs or SOP.",
    },
  ]);

  // Enables your `.light body { ... }` styles
  useEffect(() => {
    document.documentElement.classList.toggle("light", !dark);
  }, [dark]);

  if (view === "dashboard") {
    return (
      <>
        <Dashboard onBackHome={() => setView("landing")} />
        <FloatingChatWidget
          open={chatOpen}
          setOpen={setChatOpen}
          input={chatInput}
          setInput={setChatInput}
          messages={chatMessages}
          setMessages={setChatMessages}
        />
      </>
    );
  }

  return (
    <div className="min-h-screen">
      <Navbar
        dark={dark}
        onToggleTheme={() => setDark((v) => !v)}
        onOpenDashboard={() => setView("dashboard")}
      />

      <Landing onOpenDashboard={() => setView("dashboard")} />

      {/* Floating chat widget ALSO on landing */}
      <FloatingChatWidget
        open={chatOpen}
        setOpen={setChatOpen}
        input={chatInput}
        setInput={setChatInput}
        messages={chatMessages}
        setMessages={setChatMessages}
      />

      <footer className="px-6 pb-8 pt-2 text-center text-xs opacity-60">
        Built for a product vibe: clean, responsive, and report-first.
      </footer>
    </div>
  );
}

function Navbar({ dark, onToggleTheme, onOpenDashboard }) {
  return (
    <nav className="flex items-center justify-between px-6 py-5">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-brand-500 to-green-400 flex items-center justify-center text-white font-bold shadow-glow">
          AV
        </div>
        <div>
          <div className="font-bold text-lg">Aussie Visa AI</div>
          <div className="text-xs opacity-60">Smart Student Visa Analyzer</div>
        </div>
      </div>

      <div className="flex items-center gap-3">
        <button onClick={onToggleTheme} className="btn-ghost">
          {dark ? "Light Mode" : "Dark Mode"}
        </button>

        <button
          onClick={onOpenDashboard}
          className="btn-primary flex items-center gap-2"
        >
          Open Dashboard
          <ArrowRight size={18} />
        </button>
      </div>
    </nav>
  );
}

function Landing({ onOpenDashboard }) {
  return (
    <>
      {/* HERO */}
      <section className="px-6 pt-20 pb-24 text-center max-w-5xl mx-auto fade-in">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6 }}
        >
          <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full border mb-6 text-sm opacity-80">
            <Sparkles size={16} />
            AI-Powered Visa Risk Review
          </div>

          <h1 className="text-5xl md:text-6xl font-bold leading-tight">
            Turn your documents into a{" "}
            <span className="bg-gradient-to-r from-brand-500 to-green-400 bg-clip-text text-transparent">
              clear visa readiness report
            </span>
            .
          </h1>

          <p className="mt-6 text-lg opacity-70 max-w-2xl mx-auto">
            Upload your transcript, bank statement, English test and CoE. Get a
            structured score, risk breakdown, strengths, weaknesses and next
            actions — instantly.
          </p>

          <div className="mt-10 flex justify-center gap-4 flex-wrap">
            <button
              onClick={onOpenDashboard}
              className="btn-primary flex items-center gap-2"
            >
              Start Free Analysis
              <ArrowRight size={18} />
            </button>

            <button onClick={onOpenDashboard} className="btn-ghost">
              View Sample Report
            </button>
          </div>

          <div className="mt-8 flex justify-center gap-2 flex-wrap">
            <span className="inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-semibold opacity-80">
              ⚡ Fast
            </span>
            <span className="inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-semibold opacity-80">
              🧾 Clear outputs
            </span>
            <span className="inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-semibold opacity-80">
              🔒 Safer decisions
            </span>
          </div>
        </motion.div>
      </section>

      {/* FEATURES */}
      <section className="px-6 pb-20 max-w-6xl mx-auto grid md:grid-cols-3 gap-8">
        <Feature
          icon={<FileText size={28} />}
          title="Structured Review"
          desc="See overall score, document insights, and a breakdown of visa risk factors."
        />

        <Feature
          icon={<ShieldCheck size={28} />}
          title="Risk Intelligence"
          desc="Identify weak areas in your SOP or financial evidence before submission."
        />

        <Feature
          icon={<Sparkles size={28} />}
          title="SOP Enhancement"
          desc="Improve clarity, tone, structure and grammar using AI suggestions."
        />
      </section>

      {/* CTA */}
      <section className="px-6 pb-24 max-w-6xl mx-auto">
        <div className="glass-card flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <div>
            <div className="text-xl font-bold">Ready to run your first report?</div>
            <div className="mt-1 text-sm opacity-70">
              Open the dashboard and upload your documents.
            </div>
          </div>
          <button
            onClick={onOpenDashboard}
            className="btn-primary flex items-center gap-2"
          >
            Open Dashboard
            <ArrowRight size={18} />
          </button>
        </div>
      </section>
    </>
  );
}

function Feature({ icon, title, desc }) {
  return (
    <div className="glass-card hover:scale-[1.02] transition-transform duration-300">
      <div className="mb-4 text-brand-400">{icon}</div>
      <h3 className="text-xl font-semibold mb-3">{title}</h3>
      <p className="opacity-70 text-sm leading-relaxed">{desc}</p>
    </div>
  );
}

/* -------------------------------
   Floating Chat Widget (SaaS vibe)
-------------------------------- */
function FloatingChatWidget({ open, setOpen, input, setInput, messages, setMessages }) {
  const listRef = useRef(null);
  const [isSending, setIsSending] = useState(false);
  const abortRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    // auto-scroll to bottom when opened / new msg
    requestAnimationFrame(() => {
      listRef.current?.scrollTo?.({ top: listRef.current.scrollHeight, behavior: "smooth" });
    });
  }, [open, messages]);

  async function send() {
    const text = input.trim();
    if (!text || isSending) return;

    const userMsg = { id: `${Date.now()}-u`, role: "user", content: text };
    setMessages((prev) => [...prev, userMsg]);
    setInput("");
    setIsSending(true);

    const botId = `${Date.now()}-a`;
    const botMsg = { id: botId, role: "assistant", content: "" };
    setMessages((prev) => [...prev, botMsg]);

    try {
      const controller = new AbortController();
      abortRef.current = controller;

      await visaChatStream(text, {
        signal: controller.signal,
        onDelta(chunk) {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === botId ? { ...m, content: m.content + chunk } : m
            )
          );
        },
      });
    } catch (err) {
      if (err.name !== "AbortError") {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === botId
              ? { ...m, content: m.content || `Sorry, something went wrong: ${err.message}` }
              : m
          )
        );
      }
    } finally {
      setIsSending(false);
      abortRef.current = null;
    }
  }

  return (
    <div className="fixed bottom-5 right-5 z-50">
      {!open ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="btn-primary shadow-glow rounded-full px-4 py-3 flex items-center gap-2"
          aria-label="Open chat"
        >
          <MessageCircle className="h-5 w-5" />
          Chat
        </button>
      ) : null}

      {open ? (
        <motion.div
          initial={{ opacity: 0, y: 12, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.18 }}
          className="w-[340px] sm:w-[380px] overflow-hidden rounded-2xl border border-white/10 bg-white/5 backdrop-blur-xl shadow-glow"
        >
          <div className="flex items-center justify-between px-4 py-3 border-b border-white/10">
            <div className="flex items-center gap-2">
              <div className="h-9 w-9 rounded-xl bg-gradient-to-br from-brand-500 to-green-400 flex items-center justify-center text-white font-bold">
                AV
              </div>
              <div>
                <div className="text-sm font-bold">Visa Assistant</div>
                <div className="text-xs opacity-70">Quick help anytime</div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded-xl p-2 hover:bg-white/10 transition"
              aria-label="Close chat"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div
            ref={listRef}
            className="max-h-[360px] overflow-auto px-4 py-3 space-y-2"
          >
            {messages.map((m) => (
              <div
                key={m.id}
                className={
                  m.role === "user"
                    ? "ml-auto max-w-[85%] rounded-2xl border border-white/10 bg-brand-500/15 px-3 py-2 text-sm"
                    : "mr-auto max-w-[85%] rounded-2xl border border-white/10 bg-white/5 px-3 py-2 text-sm"
                }
              >
                <ReactMarkdown remarkPlugins={[remarkGfm]}>{m.content}</ReactMarkdown>
              </div>
            ))}
          </div>

          <div className="px-3 py-3 border-t border-white/10">
            <div className="flex items-end gap-2">
              <textarea
                rows={2}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                className="input-field resize-none"
                placeholder="Ask about documents, SOP, financial proof…"
                disabled={isSending}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    send();
                  }
                }}
              />
              <button
                type="button"
                onClick={send}
                className="btn-primary rounded-xl px-3 py-3"
                aria-label="Send"
                disabled={isSending}
              >
                {isSending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              </button>
            </div>
            <div className="mt-2 text-[11px] opacity-60">
              Tip: Ask short questions like “How to explain large deposits?”
            </div>
          </div>
        </motion.div>
      ) : null}
    </div>
  );
}

function buildQuickReply(text) {
  const t = text.toLowerCase();

  if (t.includes("bank") || t.includes("statement") || t.includes("fund")) {
    return "For bank statements: keep 3–6 months, explain large deposits, show sponsor/source of funds, and ensure names match your application. Attach evidence for any big one-time transactions.";
  }

  if (t.includes("sop") || t.includes("gs") || t.includes("statement")) {
    return "For SOP: explain why Australia, why this course, how it fits your background, and your post-study plan (return intent). Keep it structured and clear.";
  }

  if (t.includes("coe")) {
    return "For the CoE: verify course dates, provider name, and student details match your passport exactly. Fix mismatches before applying.";
  }

  if (t.includes("english") || t.includes("ielts") || t.includes("pte") || t.includes("toefl")) {
    return "For English tests: confirm your scores meet visa + university requirements and that the test is valid. Ensure name/DOB match your passport.";
  }

  return "Tell me what you’re working on: Transcript, Bank Statement, English Test, CoE, Passport/ID, or SOP. I’ll tell you what’s usually checked and what to improve.";
}