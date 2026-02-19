import { useEffect, useMemo, useState } from "react";
import { fetchPolicyVersions, submitVisaReview, submitSopAnalyze } from "./api";
import "./styles.css";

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
        accept=".pdf,.png,.jpg,.jpeg,.txt,.doc,.docx"
        onChange={(e) => onChange(e.target.files?.[0] || null)}
      />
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

/* ---------- Pages ---------- */
function VisaPage({
  policyVersions,
  policyVersion,
  setPolicyVersion,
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

  return (
    <div className="grid">
      <Card
        title="Visa Analyzer"
        right={
          <div className="policy-row">
            <label className="label">Policy</label>
            <select
              className="select"
              value={policyVersion}
              onChange={(e) => setPolicyVersion(e.target.value)}
            >
              {policyVersions.length ? (
                policyVersions.map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))
              ) : (
                <option value="">(no policies found)</option>
              )}
            </select>
          </div>
        }
      >
        <div className="form">
          <FileField label="Transcript" onChange={(f) => onFileChange("transcript", f)} />
          <FileField label="Bank Statement" onChange={(f) => onFileChange("bank_statement", f)} />
          <FileField label="English Test" onChange={(f) => onFileChange("english_proficiency_test", f)} />
          <FileField label="CoE" onChange={(f) => onFileChange("coe", f)} />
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
              {Array.isArray(result.next_actions) && result.next_actions.length ? (
                <ul className="list">
                  {result.next_actions.map((x, i) => (
                    <li key={i}>{x}</li>
                  ))}
                </ul>
              ) : null}
            </Card>

            <div className="row2">
              <Card
                title="Rule Score"
                right={<span className="score">{Math.round(result.rule_score ?? 0)} / 100</span>}
              >
                <Progress value={result.rule_score ?? 0} />
                <div className="mini">
                  {(result.rule_score_breakdown || []).map((it, idx) => (
                    <div className="mini-row" key={idx}>
                      <Badge type={statusBadgeType(it.result)}>{it.result}</Badge>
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

            <details className="details">
              <summary>Extracted Facts (for transparency)</summary>
              <JsonBlock data={result.extracted_facts || {}} />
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

  const [policyVersions, setPolicyVersions] = useState([]);
  const [policyVersion, setPolicyVersion] = useState("");

  const [files, setFiles] = useState({
    transcript: null,
    bank_statement: null,
    english_proficiency_test: null,
    coe: null,
  });

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);

  const [sopFile, setSopFile] = useState(null);
  const [sopLoading, setSopLoading] = useState(false);
  const [sopError, setSopError] = useState("");
  const [sopResult, setSopResult] = useState(null);

  useEffect(() => {
    (async () => {
      try {
        const list = await fetchPolicyVersions();
        setPolicyVersions(list || []);
        if (list?.length) setPolicyVersion(list[list.length - 1]);
      } catch (e) {
        console.warn("Policy versions fetch failed:", e);
      }
    })();
  }, []);

  async function handleAnalyzeVisa() {
    setError("");
    setResult(null);

    if (!files.transcript || !files.bank_statement || !files.english_proficiency_test || !files.coe) {
      setError("Please upload Transcript, Bank Statement, English Test, and CoE.");
      return;
    }

    try {
      setLoading(true);
      const data = await submitVisaReview({ files, policyVersion });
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

  return (
    <div className="page">
      <header className="header">
        <div className="brand">
          <div className="logo">AV</div>
          <div>
            <div className="title">AI Visa Reviewer</div>
            <div className="subtitle">Australia Student Visa — Document + SOP Evaluation</div>
          </div>
        </div>

        <div className="header-right">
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
      </div>

      <main className="container">
        {activeTab === "visa" ? (
          <VisaPage
            policyVersions={policyVersions}
            policyVersion={policyVersion}
            setPolicyVersion={setPolicyVersion}
            files={files}
            setFiles={setFiles}
            loading={loading}
            error={error}
            result={result}
            onAnalyzeVisa={handleAnalyzeVisa}
          />
        ) : (
          <SopPage
            sopFile={sopFile}
            setSopFile={setSopFile}
            sopLoading={sopLoading}
            sopError={sopError}
            sopResult={sopResult}
            onAnalyzeSop={handleAnalyzeSop}
          />
        )}
      </main>
    </div>
  );
}