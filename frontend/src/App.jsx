import { useMemo, useState } from 'react';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000';
const acceptedExtensions = '.pdf,.docx,.txt';

const emptyVisaFiles = {
  transcript: null,
  bank_statement: null,
  english_proficiency_test: null,
  coe: null
};

function renderLabel(key) {
  const labels = {
    transcript: 'Transcript',
    bank_statement: 'Bank Statement',
    english_proficiency_test: 'English Proficiency Test',
    coe: 'COE'
  };
  return labels[key] || key;
}

function App() {
  const [activeTab, setActiveTab] = useState('visa');
  const [visaFiles, setVisaFiles] = useState(emptyVisaFiles);
  const [sopFile, setSopFile] = useState(null);

  const [visaLoading, setVisaLoading] = useState(false);
  const [sopLoading, setSopLoading] = useState(false);
  const [visaResult, setVisaResult] = useState(null);
  const [sopResult, setSopResult] = useState(null);
  const [visaError, setVisaError] = useState('');
  const [sopError, setSopError] = useState('');

  const canSubmitVisa = useMemo(() => {
    return Object.values(visaFiles).every((value) => value instanceof File);
  }, [visaFiles]);

  const handleVisaFile = (field, file) => {
    setVisaFiles((prev) => ({ ...prev, [field]: file || null }));
  };

  const submitVisaReview = async (event) => {
    event.preventDefault();
    setVisaError('');
    setVisaResult(null);
    setVisaLoading(true);

    try {
      const formData = new FormData();
      formData.append('transcript', visaFiles.transcript);
      formData.append('bank_statement', visaFiles.bank_statement);
      formData.append('english_proficiency_test', visaFiles.english_proficiency_test);
      formData.append('coe', visaFiles.coe);

      const response = await fetch(`${API_URL}/api/visa-review`, {
        method: 'POST',
        body: formData
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.detail || 'Failed to analyze visa documents');
      }

      setVisaResult(await response.json());
    } catch (error) {
      setVisaError(error.message);
    } finally {
      setVisaLoading(false);
    }
  };

  const submitSopReview = async (event) => {
    event.preventDefault();
    setSopError('');
    setSopResult(null);
    setSopLoading(true);

    try {
      const formData = new FormData();
      formData.append('sop_document', sopFile);

      const response = await fetch(`${API_URL}/api/sop-analyze`, {
        method: 'POST',
        body: formData
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.detail || 'Failed to analyze SOP');
      }

      setSopResult(await response.json());
    } catch (error) {
      setSopError(error.message);
    } finally {
      setSopLoading(false);
    }
  };

  return (
    <div className="app-shell">
      <header className="hero">
        <h1>AI Visa Reviewer & Risk Analyzer</h1>
        <p>Upload documents for LLM-only assessment, risk scoring, and applicant detail extraction.</p>
      </header>

      <div className="tabs">
        <button
          type="button"
          className={activeTab === 'visa' ? 'tab active' : 'tab'}
          onClick={() => setActiveTab('visa')}
        >
          Visa Review
        </button>
        <button
          type="button"
          className={activeTab === 'sop' ? 'tab active' : 'tab'}
          onClick={() => setActiveTab('sop')}
        >
          SOP Analyzer
        </button>
      </div>

      {activeTab === 'visa' && (
        <section className="panel">
          <h2>Upload Visa Documents</h2>
          <p className="hint">Supported formats: PDF, DOCX, TXT</p>

          <form onSubmit={submitVisaReview} className="form-grid">
            {Object.keys(emptyVisaFiles).map((field) => (
              <label className="file-card" key={field}>
                <span>{renderLabel(field)}</span>
                <input
                  type="file"
                  accept={acceptedExtensions}
                  onChange={(event) => handleVisaFile(field, event.target.files?.[0])}
                />
                <small>{visaFiles[field] ? visaFiles[field].name : 'No file selected'}</small>
              </label>
            ))}

            <button className="primary" type="submit" disabled={!canSubmitVisa || visaLoading}>
              {visaLoading ? 'Analyzing Documents...' : 'Analyze Visa Application'}
            </button>
          </form>

          {visaError && <p className="error">{visaError}</p>}

          {visaResult && (
            <div className="result-grid">
              <div className="result-card">
                <h3>Overall</h3>
                <p className="score">{Math.round(visaResult.overall_score)}</p>
                <p><strong>Risk:</strong> {visaResult.overall_risk}</p>
                <p>{visaResult.summary}</p>
              </div>

              <div className="result-card">
                <h3>Extracted Applicant Profile</h3>
                <ul className="clean-list">
                  {Object.entries(visaResult.extracted_profile || {}).map(([key, value]) => (
                    <li key={key}><strong>{key.replaceAll('_', ' ')}:</strong> {String(value || 'N/A')}</li>
                  ))}
                </ul>
              </div>

              <div className="result-card full-width">
                <h3>Uploaded Document Details</h3>
                <ul className="clean-list">
                  {visaResult.document_overview?.map((doc) => (
                    <li key={doc.type}>
                      <strong>{doc.type}</strong>: {doc.filename} ({doc.extension}) • extracted chars: {doc.extracted_chars}
                    </li>
                  ))}
                </ul>
              </div>

              <div className="result-card full-width">
                <h3>Risk Factors</h3>
                <ul className="clean-list spaced">
                  {visaResult.factors?.map((factor) => (
                    <li key={factor.name}>
                      <strong>{factor.name}</strong> — Score: {Math.round(factor.score)} | Risk: {factor.risk}
                      <p>{factor.feedback}</p>
                      <small>Evidence: {factor.evidence}</small>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="result-card full-width">
                <h3>Next Actions</h3>
                <ul className="clean-list">
                  {visaResult.next_actions?.map((item, idx) => (
                    <li key={`${item}-${idx}`}>{item}</li>
                  ))}
                </ul>
              </div>
            </div>
          )}
        </section>
      )}

      {activeTab === 'sop' && (
        <section className="panel">
          <h2>Upload SOP</h2>
          <p className="hint">Upload a single SOP file for dedicated analysis.</p>

          <form onSubmit={submitSopReview} className="form-grid">
            <label className="file-card">
              <span>SOP Document</span>
              <input
                type="file"
                accept={acceptedExtensions}
                onChange={(event) => setSopFile(event.target.files?.[0] || null)}
              />
              <small>{sopFile ? sopFile.name : 'No file selected'}</small>
            </label>

            <button className="primary" type="submit" disabled={!sopFile || sopLoading}>
              {sopLoading ? 'Analyzing SOP...' : 'Analyze SOP'}
            </button>
          </form>

          {sopError && <p className="error">{sopError}</p>}

          {sopResult && (
            <div className="result-grid">
              <div className="result-card">
                <h3>Overall SOP Score</h3>
                <p className="score">{Math.round(sopResult.overall_score)}</p>
                <p>{sopResult.summary}</p>
              </div>

              <div className="result-card">
                <h3>Source Document</h3>
                <ul className="clean-list">
                  <li><strong>File:</strong> {sopResult.source_document?.filename || 'N/A'}</li>
                  <li><strong>Type:</strong> {sopResult.source_document?.extension || 'N/A'}</li>
                  <li><strong>Extracted chars:</strong> {sopResult.source_document?.extracted_chars || 0}</li>
                </ul>
              </div>

              <div className="result-card full-width">
                <h3>Dimension Breakdown</h3>
                <ul className="clean-list spaced">
                  {sopResult.dimensions?.map((dimension) => (
                    <li key={dimension.name}>
                      <strong>{dimension.name}</strong> — Score: {Math.round(dimension.score)}
                      <p>{dimension.feedback}</p>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="result-card">
                <h3>Strengths</h3>
                <ul className="clean-list">
                  {sopResult.strengths?.map((item, idx) => (
                    <li key={`${item}-${idx}`}>{item}</li>
                  ))}
                </ul>
              </div>

              <div className="result-card">
                <h3>Weaknesses</h3>
                <ul className="clean-list">
                  {sopResult.weaknesses?.map((item, idx) => (
                    <li key={`${item}-${idx}`}>{item}</li>
                  ))}
                </ul>
              </div>

              <div className="result-card full-width">
                <h3>Improvements</h3>
                <ul className="clean-list">
                  {sopResult.improvements?.map((item, idx) => (
                    <li key={`${item}-${idx}`}>{item}</li>
                  ))}
                </ul>
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}

export default App;
