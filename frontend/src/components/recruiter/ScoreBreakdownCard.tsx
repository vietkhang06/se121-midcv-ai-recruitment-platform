'use client';

import { evidencePresentation } from '@/lib/evidencePresentation';
import { statusLabel } from '@/lib/statusLabels';
import React from 'react';
import { MatchInspectionData } from '@/types';
import { CheckCircle2, Calculator, FileCheck, ChevronDown, Code2 } from 'lucide-react';
import { useLanguage } from '@/context/LanguageContext';

interface ScoreBreakdownCardProps {
  data: MatchInspectionData;
}

function skillRowBadge(status: string, vi: boolean) {
  if (status === 'MATCH') {
    return {
      label: vi ? 'Đạt' : 'Matched',
      cls: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800',
    };
  }
  if (status === 'PENDING' || status === 'INSUFFICIENT_EVIDENCE' || status === 'NOT_AVAILABLE' || status === 'UNKNOWN') {
    return {
      label: vi ? 'Chưa đủ dữ liệu' : 'Insufficient data',
      cls: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800',
    };
  }
  return {
    label: vi ? 'Còn thiếu' : 'Missing',
    cls: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800',
  };
}

function factorDisplayName(name: string, vi: boolean): string {
  const lower = name.toLowerCase();
  if (lower.includes('skill') && lower.includes('req')) return vi ? 'Kỹ năng bắt buộc' : 'Required skills';
  if (lower.includes('skill') && lower.includes('pref')) return vi ? 'Kỹ năng ưu tiên' : 'Preferred skills';
  if (lower.includes('exp')) return vi ? 'Kinh nghiệm làm việc' : 'Work experience';
  if (lower.includes('edu')) return vi ? 'Học vấn & bằng cấp' : 'Education';
  if (lower.includes('sem') || lower.includes('vector') || lower.includes('proj')) return vi ? 'Ngữ nghĩa & dự án (AI)' : 'Semantic & projects';
  if (lower.includes('github')) return vi ? 'Tín hiệu GitHub bổ trợ' : 'GitHub supporting signal';
  return name;
}

export const ScoreBreakdownCard: React.FC<ScoreBreakdownCardProps> = ({ data }) => {
  const { locale } = useLanguage();
  const vi = locale === 'vi';
  const evidences = data.evidences ?? [];

  const findRelatedEvidenceId = (skillName: string): string | null => {
    const needle = skillName.trim().toLowerCase();
    if (!needle) return null;
    const found = evidences.find(
      (ev) =>
        (ev.requirementText && ev.requirementText.toLowerCase().includes(needle)) ||
        (ev.snippet && ev.snippet.toLowerCase().includes(needle))
    );
    return found ? `evidence-${found.id || evidences.indexOf(found)}` : null;
  };

  const renderSkillRow = (
    item: { skillName: string; status: string; evidenceText?: string | null },
    idx: number,
    isPreferred = false
  ) => {
    const badge = isPreferred && item.status !== 'MATCH'
      ? {
          label: item.status === 'PENDING' || item.status === 'INSUFFICIENT_EVIDENCE'
            ? (vi ? 'Chưa đủ dữ liệu' : 'Insufficient data')
            : (vi ? 'Chưa có' : 'Not provided'),
          cls: 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
        }
      : skillRowBadge(item.status, vi);

    const rawEvidence = item.evidenceText?.trim();
    const meaningfulNote = rawEvidence && rawEvidence.toLowerCase() !== item.skillName.trim().toLowerCase()
      ? rawEvidence
      : null;
    const anchorId = item.status === 'MATCH' ? findRelatedEvidenceId(item.skillName) : null;

    return (
      <li key={`${item.skillName}-${idx}`} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
        <div className="min-w-0 flex-1 space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-[var(--heading)]">{item.skillName}</span>
            {anchorId && (
              <a
                href={`#${anchorId}`}
                className="text-xs font-medium text-[var(--primary)] hover:underline"
              >
                {vi ? 'Xem minh chứng' : 'View evidence'}
              </a>
            )}
          </div>
          {meaningfulNote && (
            <p className="text-xs text-[var(--text-secondary)] break-words">{meaningfulNote}</p>
          )}
        </div>
        <span className={`shrink-0 rounded-md border px-2 py-0.5 text-xs font-semibold ${badge.cls}`}>
          {badge.label}
        </span>
      </li>
    );
  };

  return (
    <div className="space-y-5 font-sans">
      {/* Skills Proficiency: Required vs Preferred */}
      <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-soft)] pb-3">
          <h2 className="flex items-center gap-2 text-base font-bold text-[var(--heading)]">
            <CheckCircle2 className="size-4 shrink-0 text-[var(--primary)]" />
            <span>{vi ? 'Đối chiếu kỹ năng' : 'Skills match'}</span>
          </h2>
          <span className="text-xs text-[var(--text-secondary)]">
            {vi ? 'Đối chiếu trực tiếp từ CV đã nộp với yêu cầu tin tuyển dụng' : 'Matched directly from submitted CV against JD'}
          </span>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="space-y-2">
            <h3 className="text-xs font-semibold text-[var(--text-secondary)]">
              {vi ? 'Bắt buộc' : 'Required'} ({data.requiredSkillsStatus.length})
            </h3>
            {data.requiredSkillsStatus.length > 0 ? (
              <ul className="divide-y divide-[var(--border-soft)] rounded-lg border border-[var(--border-soft)] px-3">
                {data.requiredSkillsStatus.map((item, idx) => renderSkillRow(item, idx, false))}
              </ul>
            ) : (
              <p className="text-xs text-[var(--text-secondary)]">
                {vi ? 'Tin tuyển dụng chưa khai báo kỹ năng bắt buộc.' : 'No required skills specified.'}
              </p>
            )}
          </div>

          <div className="space-y-2">
            <h3 className="text-xs font-semibold text-[var(--text-secondary)]">
              {vi ? 'Ưu tiên' : 'Preferred'} ({data.preferredSkillsStatus.length})
            </h3>
            {data.preferredSkillsStatus.length > 0 ? (
              <ul className="divide-y divide-[var(--border-soft)] rounded-lg border border-[var(--border-soft)] px-3">
                {data.preferredSkillsStatus.map((item, idx) => renderSkillRow(item, idx, true))}
              </ul>
            ) : (
              <p className="text-xs text-[var(--text-secondary)]">
                {vi ? 'Không có kỹ năng ưu tiên bổ sung.' : 'No preferred skills specified.'}
              </p>
            )}
          </div>
        </div>
      </section>

      {/* Expandable: Chi tiết cách tính điểm */}
      <details className="group rounded-xl border border-[var(--border)] bg-[var(--surface)]">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 p-4 sm:p-5 text-sm font-bold text-[var(--heading)]">
          <span className="flex items-center gap-2">
            <Calculator className="size-4 shrink-0 text-[var(--primary)]" />
            <span>{vi ? 'Chi tiết cách tính điểm' : 'Score calculation details'}</span>
          </span>
          <span className="flex items-center gap-3 text-xs font-normal text-[var(--text-secondary)]">
            <span>
              {vi ? 'Điểm lõi JD–CV:' : 'Core JD–CV:'}{' '}
              <strong className="text-[var(--heading)]">
                {data.coreScore !== null && data.coreScore !== undefined ? `${data.coreScore.toFixed(1)}%` : 'N/A'}
              </strong>
            </span>
            {data.githubScoreActive && data.githubScore !== null && data.githubScore !== undefined && (
              <span>
                GitHub: <strong className="text-[var(--heading)]">{data.githubScore.toFixed(1)}%</strong>
              </span>
            )}
            <ChevronDown className="size-4 transition-transform group-open:rotate-180" />
          </span>
        </summary>

        <div className="border-t border-[var(--border-soft)] p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
            <span>
              {vi ? 'Phương pháp ngữ nghĩa:' : 'Semantic method:'}{' '}
              <strong className="text-[var(--heading)]">
                {data.calculationStatus === 'PGVECTOR_READY'
                  ? (vi ? 'Pgvector (đã xác thực)' : 'Pgvector (verified)')
                  : data.calculationStatus === 'PENDING_VECTOR'
                    ? (vi ? 'Điểm tạm (đang chờ vector)' : 'Provisional (pending vector)')
                    : data.calculationStatus === 'FALLBACK_USED'
                      ? (vi ? 'Điểm tạm (dự phòng)' : 'Provisional (fallback)')
                      : statusLabel(data.calculationStatus || 'UNKNOWN', locale)}
              </strong>
            </span>
            <span>
              {data.githubScoreActive
                ? (vi ? 'Kết hợp Core JD–CV và GitHub theo chính sách tin' : 'Combines Core JD–CV and GitHub per job policy')
                : (vi ? 'Tính 100% trên Core JD–CV (không trừ điểm khi thiếu GitHub)' : '100% Core JD–CV (zero penalty without GitHub)')}
            </span>
          </div>

          <div className="divide-y divide-[var(--border-soft)] rounded-lg border border-[var(--border-soft)]">
            {data.matchFactors.map((factor, idx) => {
              const isNotAvailable =
                factor.score === null ||
                factor.status === 'PENDING' ||
                factor.status === 'NOT_APPLICABLE' ||
                factor.status === 'INSUFFICIENT_EVIDENCE' ||
                factor.status === 'LEGACY_MISSING_DATA' ||
                factor.status === 'ACCESS_RESTRICTED';

              return (
                <div key={idx} className="p-3.5 space-y-1.5 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-[var(--heading)]">
                        {factorDisplayName(factor.factorName, vi)}
                      </span>
                      <span className={`rounded-md border px-2 py-0.5 text-xs font-semibold ${
                        isNotAvailable || factor.status === 'MISSING_EVIDENCE' || factor.status === 'ERROR'
                          ? 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800'
                          : 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800'
                      }`}>
                        {statusLabel(factor.status || (isNotAvailable ? 'NOT_AVAILABLE' : 'AVAILABLE'), locale)}
                      </span>
                    </div>

                    <div className="flex items-center gap-4 text-xs">
                      <span className="text-[var(--text-secondary)]">
                        {vi ? 'Điểm:' : 'Score:'}{' '}
                        <strong className="text-[var(--heading)]">
                          {factor.score === null ? (vi ? 'Chưa có dữ liệu' : 'Unavailable') : `${factor.score.toFixed(1)}%`}
                        </strong>
                      </span>
                      {factor.weightedContribution !== undefined && (
                        <span className="text-[var(--text-secondary)]">
                          {vi ? 'Đóng góp:' : 'Contribution:'}{' '}
                          <strong className="text-emerald-700 dark:text-emerald-400">
                            +{factor.weightedContribution.toFixed(2)}
                          </strong>
                        </span>
                      )}
                    </div>
                  </div>

                  {factor.explanation && (
                    <p className="text-xs text-[var(--text-secondary)]">{factor.explanation}</p>
                  )}
                  {factor.evidence && (
                    <p className="text-xs text-[var(--heading)] bg-[var(--surface-secondary)] rounded-md px-2.5 py-1.5">
                      <strong>{vi ? 'Minh chứng:' : 'Evidence:'}</strong> {factor.evidence}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </details>

      {/* Evidence Audit Map */}
      <section id="evidence-audit-map" className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-soft)] pb-3">
          <h2 className="flex items-center gap-2 text-base font-bold text-[var(--heading)]">
            <FileCheck className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <span>{vi ? 'Minh chứng đối sánh' : 'Grounded evidences'}</span>
          </h2>
          <span className="rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300">
            {evidences.length} {vi ? 'mục đã lưu' : 'saved items'}
          </span>
        </div>

        {evidences.length > 0 ? (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {evidences.map((ev, idx) => {
              const source = evidencePresentation(ev, locale);
              return (
                <div
                  key={ev.id || idx}
                  id={`evidence-${ev.id || idx}`}
                  className="rounded-lg border border-[var(--border-soft)] bg-[var(--surface-secondary)] p-3.5 space-y-2 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded bg-blue-50 px-2 py-0.5 font-semibold text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
                        {source.source}
                      </span>
                      {ev.section && (
                        <span className="rounded bg-[var(--surface)] px-2 py-0.5 font-medium text-[var(--text-secondary)] border border-[var(--border-soft)]">
                          {ev.section}
                        </span>
                      )}
                      {ev.requirementText && (
                        <span className="font-semibold text-[var(--heading)]">{ev.requirementText}</span>
                      )}
                    </div>
                    <span className="rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                      {ev.validationStatus
                        ? statusLabel(ev.validationStatus, locale)
                        : (vi ? 'Chưa rõ xác minh' : 'Unverified')}
                    </span>
                  </div>

                  <div className="rounded-md border border-[var(--border-soft)] bg-[var(--surface)] p-2.5 space-y-1">
                    <span className="block text-[11px] font-medium text-[var(--text-secondary)]">
                      {source.verbatim
                        ? (vi ? 'Trích dẫn nguyên văn từ nguồn đã lưu' : 'Verbatim excerpt from saved source')
                        : (vi ? 'Giá trị trích xuất / tự khai' : 'Extracted / self-declared value')}
                    </span>
                    <p className="text-[var(--heading)] leading-relaxed break-words">
                      {source.verbatim ? `“${ev.snippet}”` : ev.snippet}
                    </p>
                  </div>

                  {ev.normalizedValue !== undefined && (
                    <div className="flex items-center justify-between text-[11px] text-[var(--text-secondary)]">
                      <span>{vi ? 'Trạng thái:' : 'Status:'} <strong className="text-[var(--heading)]">{ev.matchStatus ? statusLabel(ev.matchStatus, locale) : '—'}</strong></span>
                      <span>{vi ? 'Giá trị:' : 'Value:'} <strong className="text-[var(--heading)]">{ev.normalizedValue}%</strong></span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <p className="text-xs text-[var(--text-secondary)]">
            {vi ? 'Chưa có minh chứng chi tiết được lưu cho kết quả này.' : 'No detailed evidence saved for this result yet.'}
          </p>
        )}
      </section>

      {/* Collapsible: Thông tin kỹ thuật */}
      <details className="group rounded-xl border border-[var(--border)] bg-[var(--surface)]">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-2 p-4 text-xs font-semibold text-[var(--text-secondary)]">
          <span className="flex items-center gap-2">
            <Code2 className="size-4 shrink-0" />
            <span>{vi ? 'Thông tin kỹ thuật' : 'Technical metadata'}</span>
          </span>
          <ChevronDown className="size-4 transition-transform group-open:rotate-180" />
        </summary>
        <div className="border-t border-[var(--border-soft)] p-4 text-xs text-[var(--text-secondary)] space-y-2">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <p className="break-all"><strong>CV Version ID:</strong> {data.cvVersionId || 'N/A'}</p>
            <p className="break-all"><strong>JD Version ID:</strong> {data.jdVersionId || 'N/A'}</p>
            <p><strong>{vi ? 'Thuật toán:' : 'Algorithm:'}</strong> {data.algorithmVersion || 'N/A'}</p>
            <p><strong>{vi ? 'Phương pháp ngữ nghĩa:' : 'Semantic method:'}</strong> {data.semanticMethod || 'N/A'}</p>
            <p><strong>{vi ? 'Model embedding:' : 'Embedding model:'}</strong> {data.embeddingModel || 'N/A'}</p>
            <p><strong>{vi ? 'Phiên bản chính sách:' : 'Policy version:'}</strong> {data.scoringPolicyVersion ?? 'N/A'}</p>
          </div>
          {data.matchFactors.length > 0 && (
            <div className="pt-2 border-t border-[var(--border-soft)] space-y-1">
              <strong className="block text-[var(--heading)]">{vi ? 'Trọng số & phương pháp từng tiêu chí:' : 'Factor weights & methods:'}</strong>
              {data.matchFactors.map((f, i) => (
                <p key={i} className="break-words">
                  {f.factorName}: {vi ? 'chuẩn' : 'configured'} {((f.configuredWeight ?? 0) * 100).toFixed(1)}% ·{' '}
                  {vi ? 'hiệu dụng' : 'effective'} {((f.effectiveWeight ?? 0) * 100).toFixed(1)}%
                  {f.calculationMethod ? ` · ${f.calculationMethod}` : ''}
                </p>
              ))}
            </div>
          )}
        </div>
      </details>
    </div>
  );
};
