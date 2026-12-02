"use client";
import { useEffect, useState } from "react";
import { Bookmark } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { inbox, failure } from "@/lib/inbox";
export function SaveJobButton({ jobId }: { jobId: string }) {
  const { user } = useAuth();
  const { locale } = useLanguage();
  const vi = locale === "vi";
  const [saved, setSaved] = useState(false);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    if (user?.role === "CANDIDATE")
      inbox<boolean>(`/jobs/${jobId}/saved`)
        .then((v) => {
          if (active) {
            setSaved(v);
            setReady(true);
          }
        })
        .catch((e) => {
          if (active) setError(failure(e));
        });
    return () => {
      active = false;
    };
  }, [jobId, user?.role]);
  if (user?.role !== "CANDIDATE") return null;
  async function toggle() {
    if (busy) return;
    setBusy(true);
    try {
      await inbox(`/jobs/${jobId}/saved`, "PUT", { saved: !saved });
      setSaved(!saved);
      setError("");
    } catch (e) {
      setError(failure(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div>
      <button
        type="button"
        className={`w-full inline-flex items-center justify-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-medium transition-colors cursor-pointer disabled:opacity-60 ${
          saved
            ? "border-[var(--primary)] bg-[var(--primary-light)] text-[var(--primary-hover)] dark:text-blue-300"
            : "border-[var(--border)] bg-[var(--surface)] text-[var(--text-primary)] hover:bg-[var(--primary-light)] hover:text-[var(--primary-hover)]"
        }`}
        disabled={!ready || busy}
        onClick={() => void toggle()}
      >
        <Bookmark size={16} fill={saved ? "currentColor" : "none"} aria-hidden="true" />
        <span>
          {saved
            ? vi
              ? "Đã lưu việc làm"
              : "Job saved"
            : vi
              ? "Lưu việc làm"
              : "Save job"}
        </span>
      </button>
      {error && <p role="alert" className="mt-1.5 text-xs text-[var(--danger)]">{error}</p>}
    </div>
  );
}
