import { submitVisaReview, submitSopAnalyze, submitSopEnhance } from "./api";
import { useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import * as Accordion from "@radix-ui/react-accordion";
import { Document, Packer, Paragraph, TextRun } from "docx";
import { saveAs } from "file-saver";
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
  Download,
  Undo2,
  User,
  Shield,
  BarChart3,
  FileCheck,
  Lightbulb,
  Target,
  Info,
  TrendingUp,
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
    data?.enhanced_full ??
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
  const [passport, setPassport] = useState(null);
  const [citizenship, setCitizenship] = useState(null);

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
    if (pickFor === "passport") setPassport(f);
    if (pickFor === "citizenship") setCitizenship(f);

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
          passport: passport || undefined,
          citizenship: citizenship || undefined,
        },
      });

      setVisaResult({
        score: data?.overall_score ?? data?.score ?? 0,
        risk: data?.overall_risk ?? data?.risk_level ?? data?.risk ?? "Medium",
        summary: data?.summary ?? "",
        highlights: normalizeList(data?.strengths),
        weaknesses: normalizeList(data?.weaknesses),
        nextActions: normalizeList(data?.next_actions),
        recommendations: normalizeList(data?.recommendations),
        factors: data?.factors ?? [],
        extractedProfile: data?.extracted_profile ?? {},
        documentOverview: data?.document_overview ?? [],
        rulesResult: data?.rules_result ?? null,
        consistencyChecks: data?.consistency_checks ?? [],
        scoring: data?.scoring ?? {},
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
        score: data?.overall_score ?? data?.score ?? 0,
        summary: data?.summary ?? "",
        dimensions: data?.dimensions ?? [],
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
  const [acceptedSuggestions, setAcceptedSuggestions] = useState(new Set());
  const [rejectedSuggestions, setRejectedSuggestions] = useState(new Set());
  // The live SOP text – starts as original, mutated by accept/reject
  const [sopLiveText, setSopLiveText] = useState("");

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

      const originalText = data?.original_text || enhanced || "";

      setSopEnhanceResult({
        originalText,
        enhancedText: enhanced,
        suggestions,
      });
      // Live text starts as the original SOP (falls back to enhanced if original unavailable)
      setSopLiveText(originalText);
      setAcceptedSuggestions(new Set());
      setRejectedSuggestions(new Set());

      setSopEnhanceStatus("done");
      toast.success("SOP enhanced ✅");
    } catch (err) {
      setSopEnhanceStatus("idle");
      toast.error(err.message);
    }
  }

  function acceptSuggestion(suggestion) {
    const key = suggestion.id || `${suggestion.original}-${suggestion.suggested}`;
    // Apply this suggestion to the live SOP text
    setSopLiveText((prev) => prev.replace(suggestion.original, suggestion.suggested));
    setAcceptedSuggestions((prev) => new Set(prev).add(key));
    toast.success("Suggestion applied ✅");
  }

  function rejectSuggestion(suggestion) {
    const key = suggestion.id || `${suggestion.original}-${suggestion.suggested}`;
    setRejectedSuggestions((prev) => new Set(prev).add(key));
    toast("Suggestion dismissed");
  }

  function undoAcceptSuggestion(suggestion) {
    const key = suggestion.id || `${suggestion.original}-${suggestion.suggested}`;
    // Reverse: replace the suggested text back with the original
    setSopLiveText((prev) => prev.replace(suggestion.suggested, suggestion.original));
    setAcceptedSuggestions((prev) => {
      const next = new Set(prev);
      next.delete(key);
      return next;
    });
    toast.success("Suggestion undone");
  }

  function undoRejectSuggestion(suggestion) {
    const key = suggestion.id || `${suggestion.original}-${suggestion.suggested}`;
    setRejectedSuggestions((prev) => {
      const next = new Set(prev);
      next.delete(key);
      return next;
    });
    toast.success("Suggestion restored");
  }

  function applyAllSuggestions() {
    const remaining = (sopEnhanceResult?.suggestions || []).filter((s) => {
      const key = s.id || `${s.original}-${s.suggested}`;
      return !acceptedSuggestions.has(key) && !rejectedSuggestions.has(key);
    });
    if (remaining.length === 0) return toast("No pending suggestions.");

    setSopLiveText((prev) => {
      let text = prev;
      for (const s of remaining) {
        if (s.original && s.suggested) {
          text = text.replace(s.original, s.suggested);
        }
      }
      return text;
    });
    setAcceptedSuggestions((prev) => {
      const next = new Set(prev);
      for (const s of remaining) {
        next.add(s.id || `${s.original}-${s.suggested}`);
      }
      return next;
    });
    toast.success(`Applied ${remaining.length} suggestion(s) ✅`);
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

                  <div className="mt-3 border-t border-white/10 pt-3">
                    <div className="mb-2 text-xs font-semibold uppercase opacity-50">Optional — helps avoid warnings</div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <UploadTile label="Passport" file={passport} onPick={() => openPicker("passport")} />
                      <UploadTile label="Citizenship / Identity Doc" file={citizenship} onPick={() => openPicker("citizenship")} />
                    </div>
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
                      className="space-y-4"
                    >
                      {/* ── SCORE HEADER ── */}
                      <div className="rounded-2xl border border-white/10 bg-white/5 p-5">
                        <div className="flex flex-wrap items-center gap-4">
                          <div className="flex items-center gap-2">
                            <div className={cn(
                              "flex h-14 w-14 items-center justify-center rounded-2xl text-xl font-black",
                              visaResult.score >= 75
                                ? "bg-emerald-400/15 text-emerald-300"
                                : visaResult.score >= 55
                                ? "bg-amber-400/15 text-amber-300"
                                : "bg-red-500/15 text-red-300"
                            )}>
                              {Math.round(visaResult.score)}
                            </div>
                            <div>
                              <div className="text-sm font-bold">Overall Score</div>
                              <div className="text-xs opacity-60">out of 100</div>
                            </div>
                          </div>
                          <Pill tone={visaResult.risk === "Low" ? "ok" : visaResult.risk === "High" ? "bad" : "warn"}>
                            <Shield className="h-3.5 w-3.5" />
                            {visaResult.risk} Risk
                          </Pill>
                        </div>
                        {visaResult.summary ? (
                          <div className="mt-4 rounded-xl border border-white/10 bg-white/[0.03] p-4 text-sm leading-relaxed opacity-90">
                            <div className="mb-1 flex items-center gap-1.5 text-xs font-bold uppercase opacity-60">
                              <Info className="h-3.5 w-3.5" /> Summary
                            </div>
                            {visaResult.summary}
                          </div>
                        ) : null}
                        {/* Score breakdown */}
                        {visaResult.scoring?.final_score != null ? (
                          <div className="mt-3 flex flex-wrap gap-3 text-xs opacity-70">
                            <span>LLM: {Math.round(visaResult.scoring.llm_score ?? 0)}</span>
                            <span>Rules: {Math.round(visaResult.scoring.rules_score ?? 0)}</span>
                            <span>Consistency: {Math.round(visaResult.scoring.consistency_score ?? 0)}</span>
                          </div>
                        ) : null}
                      </div>

                      {/* ── PERSONAL INFORMATION ── */}
                      {visaResult.extractedProfile && Object.keys(visaResult.extractedProfile).length > 0 ? (
                        <div className="rounded-2xl border border-white/10 bg-white/5 p-5">
                          <div className="mb-3 flex items-center gap-2">
                            <User className="h-4 w-4 opacity-70" />
                            <div className="text-sm font-bold">Applicant Profile</div>
                          </div>
                          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                            {[
                              ["Full Name", visaResult.extractedProfile.full_name],
                              ["Nationality", visaResult.extractedProfile.nationality || visaResult.extractedProfile.country_of_origin],
                              ["Country of Origin", visaResult.extractedProfile.country_of_origin],
                              ["Destination", visaResult.extractedProfile.destination_country],
                              ["Program", visaResult.extractedProfile.program],
                              ["Institution", visaResult.extractedProfile.institution],
                              ["Passport No.", visaResult.extractedProfile.passport_number],
                              ["Passport Expiry", visaResult.extractedProfile.passport_expiry],
                            ]
                              .filter(([, v]) => v)
                              .map(([label, value]) => (
                                <div key={label} className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2">
                                  <div className="text-[11px] font-semibold uppercase opacity-50">{label}</div>
                                  <div className="mt-0.5 text-sm">{value}</div>
                                </div>
                              ))}
                          </div>
                          {/* Detailed summaries */}
                          <div className="mt-3 grid gap-3 sm:grid-cols-3">
                            {[
                              ["Financial Summary", visaResult.extractedProfile.funds_summary],
                              ["English Summary", visaResult.extractedProfile.english_summary],
                              ["Timeline", visaResult.extractedProfile.timeline_summary],
                            ]
                              .filter(([, v]) => v)
                              .map(([label, value]) => (
                                <div key={label} className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5">
                                  <div className="text-[11px] font-semibold uppercase opacity-50">{label}</div>
                                  <div className="mt-1 text-sm leading-relaxed opacity-85">{value}</div>
                                </div>
                              ))}
                          </div>
                        </div>
                      ) : null}

                      {/* ── DOCUMENT OVERVIEW ── */}
                      {visaResult.documentOverview?.length > 0 ? (
                        <div className="rounded-2xl border border-white/10 bg-white/5 p-5">
                          <div className="mb-3 flex items-center gap-2">
                            <FileCheck className="h-4 w-4 opacity-70" />
                            <div className="text-sm font-bold">Documents Reviewed</div>
                          </div>
                          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                            {visaResult.documentOverview.map((doc, i) => (
                              <div key={i} className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2">
                                <FileText className="h-4 w-4 shrink-0 opacity-50" />
                                <div className="min-w-0">
                                  <div className="text-sm font-semibold">{doc.type}</div>
                                  <div className="truncate text-xs opacity-50">
                                    {doc.filename}
                                    {doc.is_image ? " (image)" : ` · ${doc.extracted_chars?.toLocaleString() ?? "?"} chars`}
                                  </div>
                                </div>
                                <CheckCircle2 className="ml-auto h-4 w-4 shrink-0 text-emerald-400" />
                              </div>
                            ))}
                          </div>
                        </div>
                      ) : null}

                      {/* ── RISK FACTOR ANALYSIS ── */}
                      {visaResult.factors?.length > 0 ? (
                        <div className="rounded-2xl border border-white/10 bg-white/5 p-5">
                          <div className="mb-3 flex items-center gap-2">
                            <BarChart3 className="h-4 w-4 opacity-70" />
                            <div className="text-sm font-bold">Risk Factor Analysis</div>
                          </div>
                          <div className="space-y-3">
                            {visaResult.factors.map((f, i) => {
                              const tone = f.risk === "Low" ? "ok" : f.risk === "High" ? "bad" : "warn";
                              const barColor =
                                f.risk === "Low"
                                  ? "bg-emerald-400"
                                  : f.risk === "High"
                                  ? "bg-red-500"
                                  : "bg-amber-400";
                              return (
                                <div key={i} className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
                                  <div className="flex items-center justify-between gap-3">
                                    <div className="flex items-center gap-2">
                                      <div className="text-sm font-bold">{f.name}</div>
                                      <Pill tone={tone}>{f.risk}</Pill>
                                    </div>
                                    <div className="text-lg font-black tabular-nums">{f.score}</div>
                                  </div>
                                  {/* Score bar */}
                                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                                    <div
                                      className={cn("h-full rounded-full transition-all", barColor)}
                                      style={{ width: `${Math.min(100, f.score)}%` }}
                                    />
                                  </div>
                                  {f.feedback ? (
                                    <div className="mt-3 text-sm leading-relaxed opacity-85">
                                      <span className="font-semibold opacity-70">Assessment: </span>{f.feedback}
                                    </div>
                                  ) : null}
                                  {f.evidence ? (
                                    <div className="mt-1.5 rounded-lg border border-white/5 bg-white/[0.02] px-3 py-2 text-xs italic leading-relaxed opacity-65">
                                      <span className="not-italic font-semibold">Evidence: </span>{f.evidence}
                                    </div>
                                  ) : null}
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      ) : null}

                      {/* ── CONSISTENCY CHECKS ── */}
                      {visaResult.consistencyChecks?.length > 0 ? (
                        <div className="rounded-2xl border border-white/10 bg-white/5 p-5">
                          <div className="mb-3 flex items-center gap-2">
                            <ClipboardList className="h-4 w-4 opacity-70" />
                            <div className="text-sm font-bold">Consistency Checks</div>
                          </div>
                          <div className="space-y-2">
                            {visaResult.consistencyChecks.map((c, i) => {
                              const icon =
                                c.status === "PASS" ? (
                                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                                ) : c.status === "FAIL" ? (
                                  <XCircle className="h-4 w-4 shrink-0 text-red-400" />
                                ) : (
                                  <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
                                );
                              return (
                                <div key={i} className="flex items-start gap-3 rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3">
                                  {icon}
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-2">
                                      <div className="text-sm font-semibold">{c.check}</div>
                                      <Pill
                                        tone={c.status === "PASS" ? "ok" : c.status === "FAIL" ? "bad" : "warn"}
                                      >
                                        {c.status}
                                      </Pill>
                                    </div>
                                    {c.details ? (
                                      <div className="mt-1 text-sm leading-relaxed opacity-75">{c.details}</div>
                                    ) : null}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      ) : null}

                      {/* ── RULES EVALUATION ── */}
                      {visaResult.rulesResult?.breakdown?.length > 0 ? (
                        <div className="rounded-2xl border border-white/10 bg-white/5 p-5">
                          <div className="mb-3 flex items-center justify-between">
                            <div className="flex items-center gap-2">
                              <Shield className="h-4 w-4 opacity-70" />
                              <div className="text-sm font-bold">Rules Evaluation</div>
                            </div>
                            <Pill
                              tone={
                                visaResult.rulesResult.status === "PASS"
                                  ? "ok"
                                  : visaResult.rulesResult.status === "FAIL"
                                  ? "bad"
                                  : "warn"
                              }
                            >
                              {visaResult.rulesResult.status} · {Math.round(visaResult.rulesResult.score ?? 0)}pts
                            </Pill>
                          </div>
                          <div className="space-y-2">
                            {visaResult.rulesResult.breakdown.map((r, i) => {
                              const icon =
                                r.status === "PASS" ? (
                                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                                ) : r.status === "FAIL" ? (
                                  <XCircle className="h-4 w-4 shrink-0 text-red-400" />
                                ) : (
                                  <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
                                );
                              return (
                                <div key={i} className="flex items-start gap-3 rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3">
                                  {icon}
                                  <div className="min-w-0 flex-1">
                                    <div className="flex items-center justify-between gap-2">
                                      <div className="text-sm font-semibold">{r.rule}</div>
                                      <span className="shrink-0 text-xs tabular-nums opacity-60">
                                        {r.points > 0 ? `+${r.points}` : r.points} pts
                                      </span>
                                    </div>
                                    {r.details ? (
                                      <div className="mt-1 text-sm leading-relaxed opacity-75">{r.details}</div>
                                    ) : null}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                          {visaResult.rulesResult.failed_rules?.length > 0 ? (
                            <div className="mt-3 rounded-xl border border-red-500/20 bg-red-500/10 px-4 py-2.5 text-sm">
                              <span className="font-semibold text-red-300">Failed rules: </span>
                              <span className="opacity-85">{visaResult.rulesResult.failed_rules.join(", ")}</span>
                            </div>
                          ) : null}
                        </div>
                      ) : null}

                      {/* ── STRENGTHS & WEAKNESSES ── */}
                      <div className="grid gap-4 sm:grid-cols-2">
                        {visaResult.highlights?.length > 0 ? (
                          <div className="rounded-2xl border border-emerald-400/20 bg-emerald-400/5 p-5">
                            <div className="mb-3 flex items-center gap-2">
                              <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                              <div className="text-sm font-bold text-emerald-200">Strengths</div>
                            </div>
                            <ul className="space-y-2">
                              {visaResult.highlights.map((x, i) => (
                                <li key={i} className="flex items-start gap-2 text-sm leading-relaxed opacity-85">
                                  <TrendingUp className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                                  {x}
                                </li>
                              ))}
                            </ul>
                          </div>
                        ) : null}
                        {visaResult.weaknesses?.length > 0 ? (
                          <div className="rounded-2xl border border-red-500/20 bg-red-500/5 p-5">
                            <div className="mb-3 flex items-center gap-2">
                              <AlertTriangle className="h-4 w-4 text-red-400" />
                              <div className="text-sm font-bold text-red-200">Weaknesses</div>
                            </div>
                            <ul className="space-y-2">
                              {visaResult.weaknesses.map((x, i) => (
                                <li key={i} className="flex items-start gap-2 text-sm leading-relaxed opacity-85">
                                  <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-400" />
                                  {x}
                                </li>
                              ))}
                            </ul>
                          </div>
                        ) : null}
                      </div>

                      {/* ── RECOMMENDATIONS ── */}
                      {visaResult.recommendations?.length > 0 ? (
                        <div className="rounded-2xl border border-brand-400/20 bg-brand-500/5 p-5">
                          <div className="mb-3 flex items-center gap-2">
                            <Lightbulb className="h-4 w-4 text-brand-300" />
                            <div className="text-sm font-bold text-brand-200">Recommendations</div>
                          </div>
                          <ul className="space-y-2">
                            {visaResult.recommendations.map((x, i) => (
                              <li key={i} className="flex items-start gap-2 text-sm leading-relaxed opacity-85">
                                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand-500/20 text-[10px] font-bold text-brand-300">
                                  {i + 1}
                                </span>
                                {x}
                              </li>
                            ))}
                          </ul>
                        </div>
                      ) : null}

                      {/* ── NEXT ACTIONS ── */}
                      {visaResult.nextActions?.length > 0 ? (
                        <div className="rounded-2xl border border-white/10 bg-white/5 p-5">
                          <div className="mb-3 flex items-center gap-2">
                            <Target className="h-4 w-4 opacity-70" />
                            <div className="text-sm font-bold">Next Actions</div>
                          </div>
                          <ul className="space-y-2">
                            {visaResult.nextActions.map((x, i) => (
                              <li key={i} className="flex items-start gap-3 rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3">
                                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white/10 text-[10px] font-bold">
                                  {i + 1}
                                </span>
                                <div className="text-sm leading-relaxed opacity-85">{x}</div>
                              </li>
                            ))}
                          </ul>
                        </div>
                      ) : null}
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
                      {/* LEFT — Your SOP (live, updates on accept) */}
                      <div className="rounded-2xl border border-white/10 bg-white/5 p-4">
                        <div className="mb-2 text-xs font-bold uppercase opacity-70">Your SOP</div>
                        <div className="max-h-[380px] overflow-auto whitespace-pre-wrap text-sm opacity-90">
                          {sopLiveText || "No SOP text available."}
                        </div>

                        <div className="mt-3 flex gap-2 flex-wrap">
                          <GhostButton
                            onClick={async () => {
                              try {
                                await navigator.clipboard.writeText(sopLiveText || "");
                                toast.success("Copied SOP ✅");
                              } catch {
                                toast.error("Copy failed.");
                              }
                            }}
                          >
                            <Copy className="h-4 w-4" />
                            Copy SOP
                          </GhostButton>
                          <GhostButton
                            onClick={async () => {
                              try {
                                const text = sopLiveText || "";
                                if (!text) return toast.error("No SOP text to export.");
                                const paragraphs = text.split(/\n/).map(
                                  (line) =>
                                    new Paragraph({
                                      children: [new TextRun({ text: line, size: 24 })],
                                      spacing: { after: 120 },
                                    })
                                );
                                const doc = new Document({
                                  sections: [{ children: paragraphs }],
                                });
                                const blob = await Packer.toBlob(doc);
                                saveAs(blob, "Enhanced_SOP.docx");
                                toast.success("SOP exported as DOCX ✅");
                              } catch {
                                toast.error("Export failed.");
                              }
                            }}
                          >
                            <Download className="h-4 w-4" />
                            Export SOP
                          </GhostButton>
                        </div>
                      </div>

                      {/* RIGHT — Suggestions */}
                      <div className="rounded-2xl border border-white/10 bg-white/5 p-4">
                        <div className="mb-2 flex items-center justify-between">
                          <div className="text-xs font-bold uppercase opacity-70">Suggestions</div>
                          {/* Apply All button */}
                          {(sopEnhanceResult.suggestions || []).some((s) => {
                            const k = s.id || `${s.original}-${s.suggested}`;
                            return !acceptedSuggestions.has(k) && !rejectedSuggestions.has(k);
                          }) ? (
                            <button
                              type="button"
                              onClick={applyAllSuggestions}
                              className="inline-flex items-center gap-1.5 rounded-xl border border-brand-400/25 bg-brand-500/10 px-3 py-1.5 text-xs font-semibold text-brand-200 transition hover:bg-brand-500/20"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Apply All
                            </button>
                          ) : null}
                        </div>
                        <div className="max-h-[380px] overflow-auto space-y-3">
                          {(sopEnhanceResult.suggestions || []).map((s) => {
                            const key = s.id || `${s.original}-${s.suggested}`;
                            const isAccepted = acceptedSuggestions.has(key);
                            const isRejected = rejectedSuggestions.has(key);
                            const isHandled = isAccepted || isRejected;

                            return (
                              <div
                                key={key}
                                className={cn(
                                  "rounded-xl border p-3 transition-all duration-300",
                                  isAccepted
                                    ? "border-emerald-400/30 bg-emerald-400/10 opacity-75"
                                    : isRejected
                                    ? "border-white/5 bg-white/[0.02] opacity-50"
                                    : "border-white/10 bg-white/5"
                                )}
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <div className="text-sm font-bold">{s.category || "Suggestion"}</div>
                                  <Pill tone={isAccepted ? "ok" : isRejected ? "neutral" : "brand"}>
                                    {isAccepted ? "Accepted" : isRejected ? "Dismissed" : s.id || "—"}
                                  </Pill>
                                </div>

                                <div className="mt-2 text-xs opacity-70">Original</div>
                                <div className={cn("text-sm", isAccepted ? "line-through opacity-60" : "opacity-90")}>
                                  {s.original}
                                </div>

                                <div className="mt-2 text-xs opacity-70">Suggested</div>
                                <div className={cn("text-sm", isAccepted ? "text-emerald-300 font-medium" : "opacity-90")}>
                                  {s.suggested}
                                </div>

                                {s.reason ? (
                                  <>
                                    <div className="mt-2 text-xs opacity-70">Reason</div>
                                    <div className="text-sm opacity-80">{s.reason}</div>
                                  </>
                                ) : null}

                                {!isHandled ? (
                                  <div className="mt-3 flex gap-2">
                                    <button
                                      type="button"
                                      onClick={() => acceptSuggestion(s)}
                                      className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/25 bg-emerald-400/10 px-3 py-1.5 text-xs font-semibold text-emerald-200 transition hover:bg-emerald-400/20"
                                    >
                                      <CheckCircle2 className="h-3.5 w-3.5" />
                                      Accept
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => rejectSuggestion(s)}
                                      className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-semibold opacity-70 transition hover:bg-white/10"
                                    >
                                      <XCircle className="h-3.5 w-3.5" />
                                      Reject
                                    </button>
                                  </div>
                                ) : (
                                  <div className="mt-3 flex gap-2">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        isAccepted
                                          ? undoAcceptSuggestion(s)
                                          : undoRejectSuggestion(s)
                                      }
                                      className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/25 bg-amber-400/10 px-3 py-1.5 text-xs font-semibold text-amber-200 transition hover:bg-amber-400/20"
                                    >
                                      <Undo2 className="h-3.5 w-3.5" />
                                      Undo
                                    </button>
                                  </div>
                                )}
                              </div>
                            );
                          })}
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