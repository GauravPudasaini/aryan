import { submitVisaReview, submitSopAnalyze, submitSopEnhance } from "./api";
import { useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import * as Accordion from "@radix-ui/react-accordion";
import {
  LayoutDashboard,
  FileUp,
  FileText,
  Sparkles,
  ArrowRight,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  ChevronDown,
  Loader2,
  ClipboardList,
  Copy,
} from "lucide-react";
import { toast } from "sonner";

const TABS = [
  { key: "visa", label: "Visa Review", icon: FileUp },
  { key: "sopAnalyze", label: "SOP Analyze", icon: FileText },
  { key: "sopEnhance", label: "SOP Enhance", icon: Sparkles },
];

function cn(...xs) {
  return xs.filter(Boolean).join(" ");
}

function normalizeList(value) {
  if (!value) return [];
  if (Array.isArray(value)) return value.filter(Boolean);
  if (typeof value === "string")
    return value.split(/\r?\n|•|-/).map((s) => s.trim()).filter(Boolean);
  return [String(value)];
}

function pickEnhancedText(data) {
  return (
    data?.enhancedText ??
    data?.enhanced_text ??
    data?.enhanced_sop ??
    data?.improved_sop ??
    ""
  );
}

function applySuggestionsToText(originalText, suggestions) {
  let out = String(originalText || "");
  const sorted = [...suggestions].sort(
    (a, b) => String(b.original || "").length - String(a.original || "").length
  );

  for (const s of sorted) {
    if (s.original && s.suggested) {
      out = out.replace(s.original, s.suggested);
    }
  }

  return out;
}

export default function Dashboard({ onBackHome }) {
  const [tab, setTab] = useState("visa");

  /* ---------------- VISA ---------------- */
  const [transcript, setTranscript] = useState(null);
  const [bank, setBank] = useState(null);
  const [english, setEnglish] = useState(null);
  const [coe, setCoe] = useState(null);

  const fileInputRef = useRef(null);
  const [pickFor, setPickFor] = useState(null);

  const [visaStatus, setVisaStatus] = useState("idle");
  const [visaResult, setVisaResult] = useState(null);

  const canRun = useMemo(
    () => transcript && bank && english && coe,
    [transcript, bank, english, coe]
  );

  function openPicker(key) {
    setPickFor(key);
    fileInputRef.current?.click();
  }

  function onPickFile(e) {
    const f = e.target.files?.[0];
    if (!f) return;

    if (pickFor === "transcript") setTranscript(f);
    if (pickFor === "bank") setBank(f);
    if (pickFor === "english") setEnglish(f);
    if (pickFor === "coe") setCoe(f);

    e.target.value = "";
  }

  async function runVisa() {
    if (!canRun) {
      toast.error("Upload all required files.");
      return;
    }

    setVisaStatus("loading");
    setVisaResult(null);

    try {
      const data = await submitVisaReview({
        files: {
          transcript,
          bank_statement: bank,
          english_proficiency_test: english,
          coe,
        },
      });

      setVisaResult({
        score: data?.overall_score ?? data?.score ?? 0,
        risk: data?.risk_level ?? data?.risk ?? "Medium",
        highlights: normalizeList(data?.strengths),
        weaknesses: normalizeList(data?.weaknesses),
        nextActions: normalizeList(data?.next_actions),
      });

      setVisaStatus("done");
      toast.success("Visa review complete ✅");
    } catch (err) {
      setVisaStatus("idle");
      toast.error(err.message);
    }
  }

  /* ---------------- SOP ANALYZE ---------------- */
  const [sopAnalyzeFile, setSopAnalyzeFile] = useState(null);
  const [sopAnalyzeStatus, setSopAnalyzeStatus] = useState("idle");
  const [sopAnalyzeResult, setSopAnalyzeResult] = useState(null);
  const sopAnalyzeRef = useRef(null);

  async function runSopAnalyze() {
    if (!sopAnalyzeFile) return toast.error("Upload SOP first.");

    setSopAnalyzeStatus("loading");

    try {
      const data = await submitSopAnalyze(sopAnalyzeFile);

      setSopAnalyzeResult({
        score: data?.score,
        strengths: normalizeList(data?.strengths),
        weaknesses: normalizeList(data?.weaknesses),
        improvements: normalizeList(data?.improvements),
      });

      setSopAnalyzeStatus("done");
      toast.success("SOP analyzed ✅");
    } catch (err) {
      setSopAnalyzeStatus("idle");
      toast.error(err.message);
    }
  }

  /* ---------------- SOP ENHANCE ---------------- */
  const [sopEnhanceFile, setSopEnhanceFile] = useState(null);
  const [sopEnhanceStatus, setSopEnhanceStatus] = useState("idle");
  const [sopEnhanceResult, setSopEnhanceResult] = useState(null);
  const sopEnhanceRef = useRef(null);

  async function runSopEnhance() {
    if (!sopEnhanceFile) return toast.error("Upload SOP first.");

    setSopEnhanceStatus("loading");
    setSopEnhanceResult(null);

    try {
      const data = await submitSopEnhance(sopEnhanceFile);

      const suggestions = data?.suggestions ?? [];

      const enhanced =
        pickEnhancedText(data) ||
        applySuggestionsToText(data?.original_text || "", suggestions);

      setSopEnhanceResult({
        enhancedText: enhanced,
        suggestions,
      });

      setSopEnhanceStatus("done");
      toast.success("SOP enhanced ✅");
    } catch (err) {
      setSopEnhanceStatus("idle");
      toast.error(err.message);
    }
  }
  function Pill({ tone = "neutral", children }) {
    const base =
      "inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs font-semibold";
    const map = {
      neutral: "border-white/10 bg-white/5",
      ok: "border-emerald-400/25 bg-emerald-400/10 text-emerald-200",
      warn: "border-amber-400/25 bg-amber-400/10 text-amber-200",
      bad: "border-red-500 bg-red-500/25 text-red-200 shadow-md",
      brand: "border-brand-400/25 bg-brand-500/10 text-brand-200",
    };
    return <span className={cn(base, map[tone] || map.neutral)}>{children}</span>;
  }

  function Card({ title, desc, right, children }) {
    return (
      <div className="glass-card">
        <div className="flex items-start justify-between gap-3 border-b border-white/10 pb-4">
          <div>
            <div className="text-base font-bold">{title}</div>
            {desc ? <div className="mt-1 text-sm opacity-70">{desc}</div> : null}
          </div>
          {right ? <div className="shrink-0">{right}</div> : null}
        </div>
        <div className="pt-5">{children}</div>
      </div>
    );
  }

  function PrimaryButton({ className = "", children, ...props }) {
    return (
      <button
        className={cn("btn-primary inline-flex items-center gap-2", className)}
        type="button"
        {...props}
      >
        {children}
      </button>
    );
  }

  function GhostButton({ className = "", children, ...props }) {
    return (
      <button
        className={cn("btn-ghost inline-flex items-center gap-2", className)}
        type="button"
        {...props}
      >
        {children}
      </button>
    );
  }

  function UploadTile({ label, file, onPick }) {
    return (
      <button
        type="button"
        onClick={onPick}
        className={cn(
          "group w-full rounded-2xl border border-white/10 bg-white/5 p-4 text-left transition",
          "hover:bg-white/10"
        )}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <div className="rounded-xl bg-white/10 p-2">
                <FileUp className="h-4 w-4" />
              </div>
              <div className="font-semibold">{label}</div>
            </div>
            <div className="mt-3 text-xs opacity-70">
              {!file ? (
                <span>Click to upload (PDF / DOCX / JPG / PNG)</span>
              ) : (
                <span className="block truncate">
                  {file.name} · {(file.size / 1024).toFixed(1)} KB
                </span>
              )}
            </div>
          </div>
          <Pill tone={file ? "ok" : "neutral"}>{file ? "Selected" : "Upload"}</Pill>
        </div>
      </button>
    );
  }

  return (
    <div className="min-h-screen">
      {/* Hidden visa file picker */}
      <input
        ref={fileInputRef}
        type="file"
        className="hidden"
        accept=".pdf,.doc,.docx,.txt,.png,.jpg,.jpeg,.webp"
        onChange={onPickFile}
      />

      {/* Hidden SOP Analyze picker */}
      <input
        ref={sopAnalyzeRef}
        type="file"
        className="hidden"
        accept=".pdf,.doc,.docx,.txt"
        onChange={(e) => {
          const f = e.target.files?.[0] || null;
          setSopAnalyzeFile(f);
          e.target.value = "";
        }}
      />

      {/* Hidden SOP Enhance picker */}
      <input
        ref={sopEnhanceRef}
        type="file"
        className="hidden"
        accept=".pdf,.doc,.docx,.txt"
        onChange={(e) => {
          const f = e.target.files?.[0] || null;
          setSopEnhanceFile(f);
          e.target.value = "";
        }}
      />

      <div className="mx-auto w-full max-w-[1280px] px-4 pb-10 pt-6 md:px-6">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-[260px_1fr]">
          {/* Sidebar */}
          <aside className="glass-card h-fit md:sticky md:top-6">
            <div className="flex items-center gap-3 border-b border-white/10 pb-4">
              <div className="rounded-2xl bg-white/10 p-2">
                <LayoutDashboard className="h-5 w-5" />
              </div>
              <div>
                <div className="font-bold">Workspace</div>
                <div className="text-xs opacity-70">Choose a tool</div>
              </div>
            </div>

            <div className="mt-4 grid gap-2">
              {TABS.map((t) => {
                const Icon = t.icon;
                const active = tab === t.key;
                return (
                  <button
                    key={t.key}
                    type="button"
                    onClick={() => setTab(t.key)}
                    className={cn(
                      "flex items-center gap-3 rounded-2xl border px-4 py-3 text-left font-semibold transition",
                      active
                        ? "border-white/10 bg-white/10"
                        : "border-transparent hover:bg-white/5"
                    )}
                  >
                    <span
                      className={cn(
                        "rounded-xl p-2",
                        active ? "bg-brand-500/15 text-brand-200" : "bg-white/10"
                      )}
                    >
                      <Icon className="h-5 w-5" />
                    </span>
                    {t.label}
                  </button>
                );
              })}
            </div>

            <div className="mt-4 border-t border-white/10 pt-4">
              <GhostButton onClick={onBackHome}>
                <ArrowRight className="h-4 w-4 rotate-180" />
                Back to website
              </GhostButton>
            </div>
          </aside>

          {/* Main */}
          <main className="flex flex-col gap-4">
            {/* Header */}
            <div className="glass-card">
              <div className="flex flex-col justify-between gap-3 md:flex-row md:items-center">
                <div>
                  <div className="text-2xl font-extrabold">
                    {tab === "visa"
                      ? "Visa Review"
                      : tab === "sopAnalyze"
                      ? "SOP Analyze"
                      : "SOP Enhance"}
                  </div>
                  <div className="mt-1 text-sm opacity-70">
                    {tab === "visa"
                      ? "Upload required docs and run analysis."
                      : tab === "sopAnalyze"
                      ? "Upload SOP and get strengths/weaknesses + improvements."
                      : "Upload SOP and generate improved SOP + suggestions."}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Pill tone="brand">AI Powered</Pill>
                  <PrimaryButton onClick={() => toast("Polished ✅")}>
                    Test Toast
                    <Sparkles className="h-4 w-4" />
                  </PrimaryButton>
                </div>
              </div>
            </div>

            {/* VISA TAB */}
            {tab === "visa" ? (
              <div className="flex flex-col gap-4">
                <Card
                  title="Upload documents"
                  desc="Transcript, Bank, English Test, CoE are required."
                  right={canRun ? <Pill tone="ok">Ready</Pill> : <Pill tone="warn">Missing</Pill>}
                >
                  <div className="grid gap-3 sm:grid-cols-2">
                    <UploadTile label="Transcript" file={transcript} onPick={() => openPicker("transcript")} />
                    <UploadTile label="Bank Statement" file={bank} onPick={() => openPicker("bank")} />
                    <UploadTile label="English Test" file={english} onPick={() => openPicker("english")} />
                    <UploadTile label="CoE" file={coe} onPick={() => openPicker("coe")} />
                  </div>

                  <div className="mt-4 flex flex-wrap items-center gap-2">
                    <PrimaryButton onClick={runVisa} disabled={!canRun || visaStatus === "loading"}>
                      {visaStatus === "loading" ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          Running…
                        </>
                      ) : (
                        <>
                          Run Review
                          <ArrowRight className="h-4 w-4" />
                        </>
                      )}
                    </PrimaryButton>
                  </div>
                </Card>

                <Card
                  title="Results"
                  desc={
                    visaStatus === "idle"
                      ? "Upload required docs and run review."
                      : visaStatus === "loading"
                      ? "Analyzing…"
                      : "Done."
                  }
                  right={<Pill tone="brand">Report</Pill>}
                >
                  {visaStatus === "idle" ? (
                    <div className="rounded-2xl border border-white/10 bg-white/5 p-4 text-sm opacity-80">
                      No report yet.
                    </div>
                  ) : null}

                  {visaStatus === "loading" ? (
                    <div className="rounded-2xl border border-white/10 bg-white/5 p-4 text-sm opacity-80">
                      Running AI review…
                    </div>
                  ) : null}

                  {visaStatus === "done" && visaResult ? (
                    <motion.div
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.25 }}
                      className="rounded-2xl border border-white/10 bg-white/5 p-4"
                    >
                      <div className="flex flex-wrap items-center gap-3">
                        <div className="text-sm font-bold">Overall Score</div>
                        <Pill tone="ok">{visaResult.score} / 100</Pill>
                        <div className="text-sm font-bold">Risk</div>
                        <Pill tone="warn">{visaResult.risk}</Pill>
                      </div>

                      <div className="mt-4 grid gap-3 sm:grid-cols-3">
                        <div className="rounded-2xl border border-white/10 bg-white/5 p-4">
                          <div className="text-xs font-bold uppercase opacity-70">Strengths</div>
                          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm opacity-85">
                            {visaResult.highlights.map((x, i) => <li key={i}>{x}</li>)}
                          </ul>
                        </div>
                        <div className="rounded-2xl border border-white/10 bg-white/5 p-4">
                          <div className="text-xs font-bold uppercase opacity-70">Weaknesses</div>
                          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm opacity-85">
                            {visaResult.weaknesses.map((x, i) => <li key={i}>{x}</li>)}
                          </ul>
                        </div>
                        <div className="rounded-2xl border border-white/10 bg-white/5 p-4">
                          <div className="text-xs font-bold uppercase opacity-70">Next Actions</div>
                          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm opacity-85">
                            {visaResult.nextActions.map((x, i) => <li key={i}>{x}</li>)}
                          </ul>
                        </div>
                      </div>
                    </motion.div>
                  ) : null}
                </Card>
              </div>
            ) : null}

            {/* SOP ANALYZE TAB */}
            {tab === "sopAnalyze" ? (
              <div className="flex flex-col gap-4">
                <Card
                  title="Upload SOP document"
                  desc="PDF, DOCX or TXT"
                  right={sopAnalyzeFile ? <Pill tone="ok">Selected</Pill> : <Pill tone="warn">Missing</Pill>}
                >
                  <UploadTile
                    label="SOP file"
                    file={sopAnalyzeFile}
                    onPick={() => sopAnalyzeRef.current?.click()}
                  />

                  <div className="mt-4 flex gap-2">
                    <PrimaryButton onClick={runSopAnalyze} disabled={sopAnalyzeStatus === "loading"}>
                      {sopAnalyzeStatus === "loading" ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          Analyzing…
                        </>
                      ) : (
                        <>
                          Analyze SOP
                          <ArrowRight className="h-4 w-4" />
                        </>
                      )}
                    </PrimaryButton>
                  </div>
                </Card>

                <Card
                  title="SOP Analyze Results"
                  desc={
                    sopAnalyzeStatus === "idle"
                      ? "Upload SOP and click Analyze."
                      : sopAnalyzeStatus === "loading"
                      ? "Analyzing…"
                      : "Done."
                  }
                  right={<Pill tone="brand">Output</Pill>}
                >
                  {sopAnalyzeStatus === "done" && sopAnalyzeResult ? (
                    <div className="grid gap-3 sm:grid-cols-3">
                      <div className="rounded-2xl border border-white/10 bg-white/5 p-4">
                        <div className="text-xs font-bold uppercase opacity-70">Strengths</div>
                        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm opacity-85">
                          {sopAnalyzeResult.strengths.map((x, i) => <li key={i}>{x}</li>)}
                        </ul>
                      </div>
                      <div className="rounded-2xl border border-white/10 bg-white/5 p-4">
                        <div className="text-xs font-bold uppercase opacity-70">Weaknesses</div>
                        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm opacity-85">
                          {sopAnalyzeResult.weaknesses.map((x, i) => <li key={i}>{x}</li>)}
                        </ul>
                      </div>
                      <div className="rounded-2xl border border-white/10 bg-white/5 p-4">
                        <div className="text-xs font-bold uppercase opacity-70">Improvements</div>
                        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm opacity-85">
                          {sopAnalyzeResult.improvements.map((x, i) => <li key={i}>{x}</li>)}
                        </ul>
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-2xl border border-white/10 bg-white/5 p-4 text-sm opacity-80">
                      {sopAnalyzeStatus === "loading" ? "Analyzing…" : "No results yet."}
                    </div>
                  )}
                </Card>
              </div>
            ) : null}

            {/* SOP ENHANCE TAB */}
            {tab === "sopEnhance" ? (
              <div className="flex flex-col gap-4">
                <Card
                  title="Upload SOP document"
                  desc="Generate improved SOP + suggestions"
                  right={sopEnhanceFile ? <Pill tone="ok">Selected</Pill> : <Pill tone="warn">Missing</Pill>}
                >
                  <UploadTile
                    label="SOP file"
                    file={sopEnhanceFile}
                    onPick={() => sopEnhanceRef.current?.click()}
                  />

                  <div className="mt-4 flex gap-2">
                    <PrimaryButton onClick={runSopEnhance} disabled={sopEnhanceStatus === "loading"}>
                      {sopEnhanceStatus === "loading" ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          Enhancing…
                        </>
                      ) : (
                        <>
                          Enhance SOP
                          <Sparkles className="h-4 w-4" />
                        </>
                      )}
                    </PrimaryButton>
                  </div>
                </Card>

                <Card
                  title="Enhanced SOP Output"
                  desc={
                    sopEnhanceStatus === "idle"
                      ? "Upload SOP and click Enhance."
                      : sopEnhanceStatus === "loading"
                      ? "Enhancing…"
                      : "Enhanced SOP ready."
                  }
                  right={<Pill tone="brand">Output</Pill>}
                >
                  {sopEnhanceStatus === "loading" ? (
                    <div className="rounded-2xl border border-white/10 bg-white/5 p-4 text-sm opacity-80">
                      Enhancing SOP…
                    </div>
                  ) : null}

                  {sopEnhanceStatus === "done" && sopEnhanceResult ? (
                    <div className="grid gap-3 lg:grid-cols-2">
                      <div className="rounded-2xl border border-white/10 bg-white/5 p-4">
                        <div className="mb-2 text-xs font-bold uppercase opacity-70">Enhanced SOP</div>
                        <div className="max-h-[380px] overflow-auto whitespace-pre-wrap text-sm opacity-90">
                          {sopEnhanceResult.enhancedText || "No enhanced text returned."}
                        </div>

                        <div className="mt-3">
                          <GhostButton
                            onClick={async () => {
                              try {
                                await navigator.clipboard.writeText(
                                  sopEnhanceResult.enhancedText || ""
                                );
                                toast.success("Copied enhanced SOP ✅");
                              } catch {
                                toast.error("Copy failed.");
                              }
                            }}
                          >
                            <Copy className="h-4 w-4" />
                            Copy Enhanced SOP
                          </GhostButton>
                        </div>
                      </div>

                      <div className="rounded-2xl border border-white/10 bg-white/5 p-4">
                        <div className="mb-2 text-xs font-bold uppercase opacity-70">Suggestions</div>
                        <div className="max-h-[380px] overflow-auto space-y-3">
                          {(sopEnhanceResult.suggestions || []).map((s) => (
                            <div
                              key={s.id || `${s.original}-${s.suggested}`}
                              className="rounded-xl border border-white/10 bg-white/5 p-3"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <div className="text-sm font-bold">{s.category || "Suggestion"}</div>
                                <Pill tone="brand">{s.id || "—"}</Pill>
                              </div>

                              <div className="mt-2 text-xs opacity-70">Original</div>
                              <div className="text-sm opacity-90">{s.original}</div>

                              <div className="mt-2 text-xs opacity-70">Suggested</div>
                              <div className="text-sm opacity-90">{s.suggested}</div>

                              {s.reason ? (
                                <>
                                  <div className="mt-2 text-xs opacity-70">Reason</div>
                                  <div className="text-sm opacity-80">{s.reason}</div>
                                </>
                              ) : null}
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-2xl border border-white/10 bg-white/5 p-4 text-sm opacity-80">
                      No results yet.
                    </div>
                  )}
                </Card>
              </div>
            ) : null}
          </main>
        </div>
      </div>
    </div>
  );
}