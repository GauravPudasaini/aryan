const API_BASE = import.meta.env.VITE_API_BASE || "http://127.0.0.1:8000";

export async function fetchPolicyVersions() {
  const res = await fetch(`${API_BASE}/api/policy/list`);
  if (!res.ok) throw new Error("Failed to fetch policy list");
  return await res.json();
}

export async function submitVisaReview({ files, policyVersion }) {
  const form = new FormData();
  form.append("transcript", files.transcript);
  form.append("bank_statement", files.bank_statement);
  form.append("english_proficiency_test", files.english_proficiency_test);
  form.append("coe", files.coe);
  if (files.sop_document) form.append("sop_document", files.sop_document);

  const url = new URL(`${API_BASE}/api/visa-review`);
  if (policyVersion) url.searchParams.set("policy_version", policyVersion);

  const res = await fetch(url.toString(), {
    method: "POST",
    body: form,
  });

  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const msg = data?.detail || "Visa review failed";
    throw new Error(msg);
  }
  return data;
}
export async function submitSopAnalyze(sopFile) {
    const base = import.meta.env.VITE_API_BASE || "http://127.0.0.1:8000";
  
    const form = new FormData();
    form.append("sop_document", sopFile);
  
    const res = await fetch(`${base}/api/sop-analyze`, {
      method: "POST",
      body: form,
    });
  
    if (!res.ok) {
      const text = await res.text();
      throw new Error(text || `SOP analyze failed (${res.status})`);
    }
  
    return await res.json();
  }