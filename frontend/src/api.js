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

export async function submitSopEnhance(sopFile, focus = "all") {
  const base = import.meta.env.VITE_API_BASE || "http://127.0.0.1:8000";

  const form = new FormData();
  form.append("sop_document", sopFile);

  const url = new URL(`${base}/api/sop-enhance`);
  url.searchParams.set("focus", focus);

  const res = await fetch(url.toString(), {
    method: "POST",
    body: form,
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(text || `SOP enhancement failed (${res.status})`);
  }

  return await res.json();
}

export async function visaChat(message) {
  const base = import.meta.env.VITE_API_BASE || "http://127.0.0.1:8000";

  const res = await fetch(`${base}/api/visa-chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message }),
  });

  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const msg = data?.detail || `Visa chat failed (${res.status})`;
    throw new Error(msg);
  }
  return data;
}

export async function visaChatStream(message, { onDelta, signal } = {}) {
  const base = import.meta.env.VITE_API_BASE || "http://127.0.0.1:8000";

  const res = await fetch(`${base}/api/visa-chat/stream`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message }),
    signal,
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(text || `Visa chat failed (${res.status})`);
  }

  if (!res.body) throw new Error("Streaming not supported by this browser");

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    let boundary;
    while ((boundary = buffer.indexOf("\n\n")) >= 0) {
      const raw = buffer.slice(0, boundary);
      buffer = buffer.slice(boundary + 2);

      const lines = raw.split("\n");
      let event = "message";
      const dataLines = [];

      for (const ln of lines) {
        if (ln.startsWith("event:")) event = ln.slice(6).trim();
        if (ln.startsWith("data:")) dataLines.push(ln.slice(5));
      }

      // IMPORTANT: preserve leading spaces in streamed chunks.
      // Many LLM token streams include a leading space (" can", " help")
      // and trimming it causes words to join together.
      const data = dataLines.join("\n");
      if (!data) continue;

      if (event === "error") {
        try {
          const parsed = JSON.parse(data);
          throw new Error(parsed?.error || "Streaming error");
        } catch (e) {
          throw new Error(typeof e?.message === "string" ? e.message : data);
        }
      }

      if (data === "[DONE]") return;
      onDelta?.(data);
    }
  }
}