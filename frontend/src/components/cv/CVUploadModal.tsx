'use client';
import { AnimatedStatusIcon } from '@/components/common/AnimatedStatusIcon';

import { notifySuccess, requestConfirmation } from '@/lib/globalFeedback';

import { statusLabel } from '@/lib/statusLabels';
import React, { useState, useEffect, useRef } from 'react';
import { CV, CVQuota } from '@/types';
import { useLanguage } from '@/context/LanguageContext';
import { SkillAutocomplete } from '@/components/common/SkillAutocomplete';
import { AnimatedModalShell, AnimatedStatus } from '@/components/motion';
import { uploadCandidateCV, fetchCVProcessingStatus, retryCVExtraction, subscribeCVProcessingEvents, createCVImageSet, createCVImageSetDraft, retryCVImagePage, replaceCVImagePage, removeCVImagePage, reorderCVImagePages, fetchCVImagePage, CVImageSet } from '@/lib/api';
import { waitForProcessing } from '@/lib/processingWait';
import {
  X,
  UploadCloud,
  FileText,
  CheckCircle2,
  Loader2,
  AlertCircle,
  RefreshCw,
  ArrowRight,
  ChevronUp, ChevronDown, Trash2,
} from 'lucide-react';

interface CVUploadModalProps {
  isOpen: boolean;
  onClose: () => void;
  onUploadSuccess?: (cv: CV) => void;
  onSuccess?: () => void;
  quota?: CVQuota | null;
}

type ProcessingStatus = 'IDLE' | 'UPLOADING' | 'QUEUED' | 'PROCESSING' | 'COMPLETED' | 'REVIEW' | 'FAILED';

const asRecord = (value: unknown): Record<string, unknown> | null =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;

export const CVUploadModal: React.FC<CVUploadModalProps> = ({ isOpen, onClose, onUploadSuccess, onSuccess, quota }) => {
  const { t, locale } = useLanguage();
  const [file, setFile] = useState<File | null>(null);
  const [imageMode, setImageMode] = useState(false);
  const [imageFiles, setImageFiles] = useState<File[]>([]);
  const [imageSet, setImageSet] = useState<CVImageSet | null>(null);
  const [imagePreviews, setImagePreviews] = useState<Record<string,string>>({});
  const [localImagePreviews, setLocalImagePreviews] = useState<string[]>([]);
  const [uploadedCv, setUploadedCv] = useState<CV | null>(null);
  const [status, setStatus] = useState<ProcessingStatus>('IDLE');
  const [errorMessage, setErrorMessage] = useState<string>('');
  const [processingProgress, setProcessingProgress] = useState<number | null>(null);
  const [processingStageMessage, setProcessingStageMessage] = useState<string>('');

  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    let active = true; const urls: string[] = [];
    if (imageSet) void Promise.all(imageSet.pages.filter(p => p.status !== 'REMOVED').map(async page => {
      try { const blob = await fetchCVImagePage(imageSet.id, page.id); const url = URL.createObjectURL(blob); if (active) { urls.push(url); setImagePreviews(old => ({ ...old, [page.id]: url })); } else URL.revokeObjectURL(url); }
      catch { /* Page metadata remains visible when preview retrieval is unavailable. */ }
    }));
    return () => { active = false; urls.forEach(URL.revokeObjectURL); };
  }, [imageSet]);

  // Extracted fields editable
  const [cvTitle, setCvTitle] = useState<string>('');
  const [extractedSkills, setExtractedSkills] = useState<string[]>([]);
  const [extractedSummary, setExtractedSummary] = useState<string>('');
  const [extractedExp, setExtractedExp] = useState<string>('');

  const handleClose = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    localImagePreviews.forEach(URL.revokeObjectURL);
    onClose();
  };

  const wasOpenRef = useRef(false);

  useEffect(() => {
    let resetFrame = 0;
    if (isOpen && !wasOpenRef.current) {
      resetFrame = window.requestAnimationFrame(() => {
        setStatus('IDLE');
        setErrorMessage('');
        setProcessingProgress(null);
        setProcessingStageMessage('');
        setFile(null);
        setUploadedCv(null);
      });
    }
    wasOpenRef.current = isOpen;

    return () => {
      if (resetFrame) window.cancelAnimationFrame(resetFrame);
      if (abortControllerRef.current) abortControllerRef.current.abort();
    };
  }, [isOpen]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const selected = e.target.files[0];
      const validExtensions = ['.pdf', '.docx', '.doc', '.png', '.jpg', '.jpeg', '.webp'];
      const hasValidExt = validExtensions.some(ext => selected.name.toLowerCase().endsWith(ext));
      
      if (!hasValidExt && !selected.type.startsWith('image/') && selected.type !== 'application/pdf') {
        setErrorMessage(t('cvUpload.errors.invalidFileType', 'Định dạng tệp không được hỗ trợ. Vui lòng tải lên PDF, DOCX, DOC hoặc ảnh PNG/JPG.'));
        return;
      }

      if (selected.size > 10 * 1024 * 1024) {
        setErrorMessage(t('cvUpload.errors.fileTooLarge', 'Dung lượng tệp vượt quá giới hạn tối đa 10MB.'));
        return;
      }

      setFile(selected);
      setUploadedCv(null);
      setCvTitle(selected.name.replace(/\.[^/.]+$/, ''));
      setErrorMessage('');
    }
  };

  const mapErrorMessage = (err: unknown): string => {
    const errorRecord = asRecord(err) || {};
    const responseBody = asRecord(errorRecord.responseBody) || {};
    const code = String(responseBody.code || errorRecord.code || '');
    const reqId = typeof responseBody.requestId === 'string' ? responseBody.requestId : '';
    const responseMessage = typeof responseBody.message === 'string' ? responseBody.message : '';

    let msg = '';
    if (code === 'INVALID_FILE' || code === 'INVALID_FILE_TYPE') {
      msg = t('cvUpload.errors.invalidFileType', 'Định dạng tệp không được hỗ trợ. Vui lòng tải lên PDF, DOCX, DOC hoặc ảnh PNG/JPG.');
    } else if (code === 'CV_QUOTA_EXCEEDED') {
      msg = responseMessage || t('cvUpload.errors.quotaExceeded', 'Tài khoản của bạn đã đạt giới hạn tối đa số lượng CV cho phép.');
    } else if (code === 'FILE_SIZE_EXCEEDED' || code === 'FILE_TOO_LARGE') {
      msg = t('cvUpload.errors.fileTooLarge', 'Dung lượng tệp vượt quá giới hạn tối đa 10MB.');
    } else if (code === 'FILE_STORAGE_FAILED') {
      msg = t('cvUpload.errors.fileStorageFailed', 'Hệ thống không thể lưu trữ tệp CV lúc này. Vui lòng thử lại.');
    } else if (code === 'CV_TEXT_EXTRACTION_FAILED') {
      msg = t('cvUpload.errors.cvTextExtractionFailed', 'Không thể trích xuất nội dung văn bản từ tệp CV đã tải lên.');
    } else if (code === 'CV_STRUCTURING_FAILED') {
      msg = t('cvUpload.errors.cvStructuringFailed', 'Không thể chuẩn hóa cấu trúc dữ liệu CV bằng AI. Vui lòng thử lại.');
    } else if (code === 'CV_PROCESSING_FAILED') {
      msg = t('cvUpload.errors.cvProcessingFailed', 'Quá trình xử lý CV gặp sự cố kỹ thuật. Vui lòng thử lại.');
    } else if (responseMessage && !responseMessage.includes('C:\\') && !responseMessage.includes('/')) {
      msg = responseMessage;
    } else {
      msg = t('cvUpload.errors.generic', 'Đã xảy ra lỗi trong quá trình xử lý CV. Vui lòng thử lại sau.');
    }

    if (reqId) {
      msg += ` (${t('common.requestId', 'Mã yêu cầu')}: ${reqId})`;
    }
    return msg;
  };

  const resolvePipelineMessage = (event: {
    message?: string | null;
    step?: string | null;
    stage?: string | null;
    status?: string | null;
  }) => {
    if (event.message && event.message.trim()) return event.message;
    const token = `${event.step || ''} ${event.stage || ''} ${event.status || ''}`.toUpperCase();
    if (token.includes('EXTRACT') || token.includes('OCR') || token.includes('TEXT')) {
      return locale === 'vi' ? 'Đang trích xuất văn bản từ CV…' : 'Extracting text from CV…';
    }
    if (token.includes('STRUCTUR') || token.includes('PARSE') || token.includes('LLM') || token.includes('AI')) {
      return locale === 'vi' ? 'Đang cấu trúc dữ liệu CV…' : 'Structuring CV data…';
    }
    if (token.includes('QUEUE')) {
      return locale === 'vi' ? 'Đang chờ hệ thống xử lý…' : 'Queued for processing…';
    }
    return '';
  };

  const pollProcessingStatus = async (cvId: string, cvEntity: CV, signal: AbortSignal) => {
    const result = await waitForProcessing({
      signal,
      poll: (requestSignal) => fetchCVProcessingStatus(cvId, requestSignal),
      subscribe: (receive) => subscribeCVProcessingEvents(
        { cvId, jobId: (cvEntity as CV & { jobId?: string }).jobId }, receive,
        () => { /* Polling remains active when SSE disconnects. */ }
      ),
      onProgress: (event) => {
        if (typeof event.progress === 'number' && Number.isFinite(event.progress)) {
          setProcessingProgress(Math.min(Math.max(Math.round(event.progress), 0), 100));
        }
        const msg = resolvePipelineMessage(event);
        if (msg) setProcessingStageMessage(msg);
      }
    });
    if (signal.aborted) return;
    if ([result.status, result.stage, result.step, result.code].some(value => ['FAILED', 'JOB_FAILED', 'CANCELLED', 'JOB_CANCELLED'].includes(value?.toUpperCase() || ''))) {
      setStatus('FAILED');
      const message = result.message || 'Quá trình trích xuất hồ sơ gặp sự cố.';
      const requestId = 'correlationId' in result && typeof result.correlationId === 'string'
        ? result.correlationId : '';
      setErrorMessage(requestId ? `${message} (${t('common.requestId', 'Mã yêu cầu')}: ${requestId})` : message);
      return;
    }
    setProcessingProgress(100);
    setStatus('COMPLETED');
    onUploadSuccess?.(cvEntity);
    onSuccess?.();
    onClose();
  };

  const handleStartProcessing = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) return;

    if (quota && !quota.canUpload) {
      setErrorMessage(t('cvUpload.errors.quotaExceeded', 'Tài khoản của bạn đã đạt giới hạn tối đa số lượng CV cho phép. Vui lòng xóa bớt CV cũ hoặc nâng cấp gói PRO.'));
      return;
    }

    setStatus('UPLOADING');
    setErrorMessage('');
    setProcessingProgress(null);
    setProcessingStageMessage(locale === 'vi' ? 'Đang tải tệp CV lên máy chủ…' : 'Uploading CV file…');

    abortControllerRef.current = new AbortController();
    const signal = abortControllerRef.current.signal;

    try {
      const savedCv = await uploadCandidateCV(
        file,
        cvTitle || file.name.replace(/\.[^/.]+$/, ''),
        undefined,
        false,
        signal
      );

      if (signal.aborted) return;

      notifySuccess(locale === 'vi' ? 'Đã tải CV lên. Đang xử lý nội dung.' : 'CV uploaded. Processing content.');
      setUploadedCv(savedCv);
      setStatus('PROCESSING');
      setProcessingProgress(null);
      setProcessingStageMessage(locale === 'vi' ? 'Đang trích xuất văn bản từ CV…' : 'Extracting text from CV…');

      await pollProcessingStatus(savedCv.id, savedCv, signal);
    } catch (err: unknown) {
      if (signal.aborted) return;
      setStatus('FAILED');
      setErrorMessage(mapErrorMessage(err));
    }
  };

  const handleRetry = async () => {
    if (uploadedCv?.id) {
      setStatus('PROCESSING');
      setErrorMessage('');
      setProcessingProgress(null);
      setProcessingStageMessage(locale === 'vi' ? 'Đang thử lại bước trích xuất dữ liệu…' : 'Retrying CV extraction…');

      abortControllerRef.current = new AbortController();
      const signal = abortControllerRef.current.signal;

      try {
        await retryCVExtraction(uploadedCv.id, signal);
        if (signal.aborted) return;
        await pollProcessingStatus(uploadedCv.id, uploadedCv, signal);
      } catch (err: unknown) {
        if (signal.aborted) return;
        setStatus('FAILED');
        setErrorMessage(mapErrorMessage(err));
      }
    } else {
      setStatus('IDLE');
      setErrorMessage('');
    }
  };

  const selectImages = (list: FileList | null) => {
    if (!list) return;
    const selected = Array.from(list);
    if (selected.some(f => !f.type.startsWith('image/') || f.size > 10 * 1024 * 1024) || selected.reduce((n, f) => n + f.size, 0) > 30 * 1024 * 1024 || selected.length > 10) {
      setErrorMessage('Chọn tối đa 10 ảnh thật, mỗi ảnh tối đa 10MB và tổng dung lượng tối đa 30MB.'); return;
    }
    localImagePreviews.forEach(URL.revokeObjectURL);
    setLocalImagePreviews(selected.map(selectedFile => URL.createObjectURL(selectedFile)));
    setImageFiles(selected); setImageSet(null); setErrorMessage('');
  };
  const startImageFlow = async () => {
    if (!imageFiles.length) return;
    try { setStatus('UPLOADING'); setProcessingStageMessage('Đang lưu ảnh và nhận dạng từng trang...');
      const result = await createCVImageSet(imageFiles, cvTitle || 'CV nhiều trang'); notifySuccess(locale === 'vi' ? 'Đã lưu ảnh CV.' : 'CV images uploaded.'); setImageSet(result); setStatus('IDLE');
    } catch (error) { setStatus('IDLE'); setErrorMessage(mapErrorMessage(error)); }
  };
  const mutateImageSet = async (operation: () => Promise<CVImageSet>) => {
    try { setImageSet(await operation()); setErrorMessage(''); } catch (error) { setErrorMessage(mapErrorMessage(error)); }
  };
  const finishImageFlow = async () => {
    if (!imageSet || imageSet.pages.filter(p => p.status !== 'REMOVED').some(p => p.status !== 'READY')) return;
    if (!await requestConfirmation(locale === 'vi' ? 'Tạo CV từ các trang ảnh này?' : 'Create CV from these pages?')) return;
    const controller = new AbortController(); abortControllerRef.current = controller;
    try { setStatus('PROCESSING'); setProcessingStageMessage('Đang tạo bản CV từ các trang đã sẵn sàng...');
      const result = await createCVImageSetDraft(imageSet.id, false, controller.signal);
      const cv = { id: result.cvId, title: imageSet.title, jobId: result.jobId } as unknown as CV;
      setUploadedCv(cv); await pollProcessingStatus(cv.id, cv, controller.signal);
    } catch (error) { if (!controller.signal.aborted) { setStatus('IDLE'); setErrorMessage(mapErrorMessage(error)); } }
  };

  const [isSaving, setIsSaving] = useState(false);

  const handleSaveParsedCV = async () => {
    if (!file && !uploadedCv) return;
    setIsSaving(true);
    setErrorMessage('');
    try {
      const targetCv = uploadedCv || await uploadCandidateCV(
        file!,
        cvTitle || file!.name.replace(/\.[^/.]+$/, ''),
        undefined,
        false
      );
      notifySuccess(locale === 'vi' ? 'Đã lưu CV.' : 'CV saved.');
      if (onUploadSuccess) onUploadSuccess(targetCv);
      if (onSuccess) onSuccess();
      handleClose();
      setStatus('IDLE');
      setFile(null);
      setUploadedCv(null);
    } catch (err: unknown) {
      setErrorMessage(mapErrorMessage(err));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <AnimatedModalShell
      isOpen={isOpen}
      onRequestClose={handleClose}
      titleId="cv-upload-modal-title"
      descriptionId="cv-upload-modal-description"
      id="cv-upload-modal"
      testId="cv-upload-modal"
      panelClassName="w-full max-w-xl bg-white dark:bg-[var(--surface)] border border-[var(--border-soft)] dark:border-[var(--border)] rounded-xl shadow-2xl p-6 sm:p-7 text-slate-800 dark:text-slate-100 relative transition-colors max-h-[90vh] overflow-y-auto"
    >
      <div aria-busy={status === 'UPLOADING' || status === 'QUEUED' || status === 'PROCESSING'}>
        
        {/* Close Button */}
        <button
          id="close-cv-upload-modal-btn"
          onClick={handleClose}
          data-autofocus="true"
          aria-label={t('common.close', 'Đóng')}
          className="absolute top-4 right-4 p-2 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[var(--surface)] transition cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Modal Header */}
        <div className="flex items-center gap-3 mb-6">
          <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-[var(--surface)] border border-blue-200 dark:border-blue-900/50 flex items-center justify-center text-[var(--primary)] dark:text-[var(--retro-sky)] shadow-sm flex-shrink-0">
            <UploadCloud className="w-5 h-5" />
          </div>
          <div>
            <span className="text-[10px] font-sans font-bold uppercase tracking-wider text-[var(--primary)] dark:text-[var(--retro-sky)] block">
            </span>
            <h3 id="cv-upload-modal-title" className="text-xl font-editorial font-bold text-slate-900 dark:text-white">
              {t('cvUpload.title', 'Tải Lên & Phân Tích CV (PDF / DOCX)')}
            </h3>
          </div>
        </div>

        {errorMessage && status !== 'FAILED' && (
          <div className="mb-4 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 flex-shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        {/* STEP: IDLE */}
        {status === 'IDLE' && imageMode && (
          <div className="space-y-4">
            <div><label className="block text-xs font-semibold mb-2">Tên CV</label><input value={cvTitle} onChange={e => setCvTitle(e.target.value)} className="w-full rounded border p-2 text-sm" /></div>
            {!imageSet && <><input type="file" accept="image/*" multiple onChange={e => selectImages(e.target.files)} className="block w-full text-sm" />
              <div className="space-y-2">{imageFiles.map((f,i) => <div key={`${f.name}-${i}`} className="flex items-center gap-3 border rounded p-2"><img src={localImagePreviews[i] || ''} alt={`Page ${i+1} preview`} className="h-16 w-12 object-cover"/><span>Trang {i+1}: {f.name}</span></div>)}</div>
              <button onClick={startImageFlow} disabled={!imageFiles.length || Boolean(quota && !quota.canUpload)} className="w-full rounded bg-[var(--primary)] p-3 text-white disabled:opacity-50">Tải ảnh lên và nhận dạng</button></>}
            {imageSet && <><ol className="space-y-3">{imageSet.pages.filter(p=>p.status !== 'REMOVED').map((page,index) => <li key={page.id} className="border rounded p-3"><div className="flex items-center gap-3"><img src={imagePreviews[page.id] || ''} alt={`Trang ${index+1}`} className="h-20 w-16 object-contain"/><div className="flex-1"><b>Trang {index+1}: {page.filename}</b><div className="text-xs">OCR: {statusLabel(page.status, locale)}</div></div>
              <button aria-label="Di chuyển lên" disabled={!index} onClick={() => { const ids=imageSet.pages.filter(p=>p.status!=='REMOVED').map(p=>p.id); [ids[index-1],ids[index]]=[ids[index],ids[index-1]]; void mutateImageSet(()=>reorderCVImagePages(imageSet.id,ids)); }}><ChevronUp/></button><button aria-label="Di chuyển xuống" disabled={index===imageSet.pages.filter(p=>p.status!=='REMOVED').length-1} onClick={() => { const ids=imageSet.pages.filter(p=>p.status!=='REMOVED').map(p=>p.id); [ids[index],ids[index+1]]=[ids[index+1],ids[index]]; void mutateImageSet(()=>reorderCVImagePages(imageSet.id,ids)); }}><ChevronDown/></button><button aria-label={locale === 'vi' ? 'Xóa trang' : 'Remove page'} onClick={async () => { if (await requestConfirmation({title: locale === 'vi' ? 'Xóa trang ảnh này?' : 'Remove this image page?', variant: 'danger'})) { await mutateImageSet(()=>removeCVImagePage(imageSet.id,page.id)); } }}><Trash2/></button>
              <label className="cursor-pointer text-xs">{locale === 'vi' ? 'Thay tệp' : 'Replace file'}<input type="file" accept="image/*" className="hidden" onChange={async e=>{const f=e.target.files?.[0]; if(f && await requestConfirmation(locale === 'vi' ? 'Thay ảnh của trang này?' : 'Replace this page image?')) await mutateImageSet(()=>replaceCVImagePage(imageSet.id,page.id,f));}}/></label>{page.status==='FAILED'&&<button onClick={()=>void mutateImageSet(()=>retryCVImagePage(imageSet.id,page.id))}>{locale === 'vi' ? 'Thử lại' : 'Retry'}</button>}</div>
              {page.extracted_text && <pre className="mt-2 max-h-20 overflow-auto whitespace-pre-wrap text-xs">{page.extracted_text}</pre>}</li>)}</ol>
              <div className="rounded bg-slate-50 p-3 text-xs whitespace-pre-wrap">{imageSet.pages.filter(p=>p.status!=='REMOVED').map(p=>p.extracted_text||'').join('\n\n')}</div>
              <button onClick={finishImageFlow} disabled={!imageSet.pages.some(p=>p.status!=='REMOVED')||imageSet.pages.filter(p=>p.status!=='REMOVED').some(p=>p.status!=='READY')} className="w-full rounded bg-[var(--primary)] p-3 text-white disabled:opacity-50">Xác nhận nội dung và tạo CV</button></>}
            <button onClick={()=>{localImagePreviews.forEach(URL.revokeObjectURL);setLocalImagePreviews([]);setImageMode(false);setImageSet(null);setImageFiles([]);}} className="text-xs underline">Quay lại tải một tệp</button>
          </div>
        )}
        {status === 'IDLE' && !imageMode && (
          <form onSubmit={handleStartProcessing} className="space-y-5">
            <button type="button" onClick={()=>setImageMode(true)} className="text-xs underline">Tạo CV từ nhiều ảnh theo thứ tự</button>
            {quota && !quota.canUpload && (
              <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-300 flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                <div className="space-y-1">
                  <p className="font-semibold">
                    {t('cvUpload.quotaExhaustedTitle', 'Đã đạt giới hạn số lượng CV')} ({quota.currentCount}/{quota.maxLimit} CV — Gói {quota.plan})
                  </p>
                  <p className="text-[11px] text-amber-700 dark:text-amber-400 leading-relaxed">
                    {quota.plan === 'STANDARD'
                      ? t('cvUpload.quotaExhaustedStandard', 'Gói STANDARD hỗ trợ tối đa 3 CV. Vui lòng nâng cấp gói PRO (5 CV) hoặc xóa bớt CV cũ để giải phóng dung lượng trước khi tải lên CV mới.')
                      : t('cvUpload.quotaExhaustedPro', 'Gói PRO đã đạt mức tối đa 5 CV. Vui lòng xóa bớt CV cũ để giải phóng dung lượng trước khi tải lên CV mới.')}
                  </p>
                </div>
              </div>
            )}
            {/* Drag & Drop Zone */}
            <div className="border-2 border-dashed border-slate-300 dark:border-[var(--border)] hover:border-[var(--border)] dark:hover:border-[var(--border)] rounded-xl p-8 text-center bg-slate-50/50 dark:bg-[var(--surface)]/40 transition cursor-pointer group">
              <input
                type="file"
                accept=".pdf,.docx,.doc,.png,.jpg,.jpeg,.webp,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/msword,image/*"
                onChange={handleFileChange}
                className="hidden"
                id="cv-file-modal-input"
              />
              <label htmlFor="cv-file-modal-input" className="cursor-pointer block space-y-2.5">
                <div className="w-12 h-12 mx-auto rounded-xl bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 flex items-center justify-center text-[var(--primary)] dark:text-[var(--retro-sky)] group-hover:scale-110 transition">
                  <FileText className="w-6 h-6" />
                </div>
                <div>
                  <span className="block text-sm font-semibold text-slate-800 dark:text-white">
                    {file ? file.name : t('cvUpload.dropzoneText', 'Nhấp hoặc kéo thả file CV tại đây')}
                  </span>
                  <span className="block text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Hỗ trợ PDF (văn bản & scan), DOCX, DOC hoặc ảnh PNG/JPG/WEBP (Tối đa 10MB)
                  </span>
                </div>
                {file && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--primary)] dark:text-[var(--retro-sky)] bg-blue-50 dark:bg-blue-950/70 border border-blue-200 dark:border-blue-800 px-2.5 py-0.5 rounded-xl">
                    <CheckCircle2 className="w-3 h-3" />
                    {t('cvUpload.fileReady', 'Đã chọn sẵn sàng')}: {(file.size / 1024).toFixed(1)} KB
                  </span>
                )}
              </label>
            </div>

            <button
              type="submit"
              disabled={!file || Boolean(quota && !quota.canUpload)}
              className="w-full py-3 rounded-xl text-xs font-semibold text-white bg-[var(--primary)] hover:bg-[var(--primary)] disabled:opacity-50 disabled:cursor-not-allowed transition shadow-md flex items-center justify-center gap-2 cursor-pointer"
            >
              <span>{t('cvUpload.startParse', 'Tải CV lên')}</span>
            </button>
          </form>
        )}

        {/* STEP: PROCESSING PIPELINE STATES */}
        {(status === 'UPLOADING' || status === 'QUEUED' || status === 'PROCESSING' || status === 'COMPLETED') && (
          <div className="py-10 text-center space-y-5">
            <div className="relative mx-auto flex h-16 w-16 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--primary-light)] overflow-hidden">
              {status === 'COMPLETED' ? (
                <AnimatedStatusIcon kind="success" />
              ) : (
                <>
                  <FileText className="h-8 w-8 text-[var(--primary)] dark:text-blue-400" aria-hidden="true" />
                  <span
                    aria-hidden="true"
                    className="midcv-doc-scan-line motion-reduce:hidden pointer-events-none absolute inset-x-2 top-0 h-0.5 rounded-full bg-[var(--primary)] shadow-[0_0_8px_var(--primary)]"
                  />
                </>
              )}
            </div>

            <div className="space-y-3 max-w-md mx-auto">
              <div className="flex items-center justify-between px-1">
                <span className="px-2.5 py-0.5 rounded-lg bg-[var(--primary-light)] border border-[var(--border)] text-[var(--primary-hover)] dark:text-blue-300 text-xs font-semibold tabular-nums">
                  {processingProgress !== null
                    ? `${locale === 'vi' ? 'Tiến độ' : 'Progress'}: ${processingProgress}%`
                    : locale === 'vi'
                      ? 'Đang xử lý…'
                      : 'Processing…'}
                </span>
                <span className="text-xs text-[var(--text-secondary)]">
                  {statusLabel(status, locale)}
                </span>
              </div>

              {/* Progress Bar (determinate when backend reports progress, indeterminate otherwise) */}
              <div className="w-full bg-[var(--surface-secondary)] rounded-full h-2.5 overflow-hidden border border-[var(--border)]">
                {processingProgress !== null ? (
                  <div
                    className="bg-[var(--primary)] h-2.5 rounded-full origin-left transition-transform duration-300 ease-out motion-reduce:transition-none"
                    style={{ transform: `scaleX(${Math.min(Math.max(processingProgress, 2), 100) / 100})` }}
                    role="progressbar"
                    aria-label={t('cvUpload.progressLabel', 'Tiến độ xử lý CV')}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={processingProgress}
                  />
                ) : (
                  <div
                    className="midcv-indeterminate-bar motion-reduce:animate-none motion-reduce:w-full h-2.5 w-1/2 rounded-full bg-[var(--primary)]"
                    role="progressbar"
                    aria-label={t('cvUpload.progressLabel', 'Tiến độ xử lý CV')}
                  />
                )}
              </div>

              <AnimatedStatus stateKey={status} isBusy={status !== 'COMPLETED'}>
                <h4 className="text-sm font-semibold text-[var(--heading)] pt-1">
                  {processingStageMessage || (
                    status === 'UPLOADING'
                      ? (locale === 'vi' ? 'Đang tải tệp CV lên máy chủ…' : 'Uploading CV file…')
                      : status === 'COMPLETED'
                        ? (locale === 'vi' ? 'Trích xuất hoàn tất! Đang mở bản nháp…' : 'Extraction complete! Opening draft…')
                        : (locale === 'vi' ? 'Đang trích xuất và cấu trúc dữ liệu CV…' : 'Extracting and structuring CV data…')
                  )}
                </h4>
              </AnimatedStatus>
              <p className="text-xs text-[var(--text-secondary)]">
                {t('cvUpload.normalizationHint', 'Chuẩn hóa kỹ năng và cấu trúc hồ sơ để bạn kiểm tra trước khi xác nhận.')}
              </p>
            </div>
          </div>
        )}

        {/* STEP: REVIEW & REFINEMENT */}
        {status === 'REVIEW' && (
          <div className="space-y-4 animate-fade-in">
            <div className="p-3 rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 text-xs text-blue-800 dark:text-blue-300 flex items-center justify-between">
              <span className="font-semibold flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-[var(--primary)] dark:text-[var(--retro-sky)] flex-shrink-0" />
                {t('cvUpload.reviewSuccess', 'Trích xuất thành công! Kiểm tra và tinh chỉnh thông tin trước khi lưu.')}
              </span>
            </div>

            <div className="space-y-3.5 text-xs">
              <div>
                <label className="block text-slate-700 dark:text-slate-300 font-semibold mb-1">
                  {t('cvUpload.cvTitleLabel', 'Tên hiển thị CV')}
                </label>
                <input
                  type="text"
                  value={cvTitle}
                  onChange={(e) => setCvTitle(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-[var(--surface)] border border-slate-200 dark:border-[var(--border)] text-slate-800 dark:text-white text-xs focus:outline-none focus:border-[var(--border)]"
                />
              </div>

              <div>
                <label className="block text-slate-700 dark:text-slate-300 font-semibold mb-1">
                  {t('cvUpload.summaryLabel', 'Tóm tắt bản thân (Extracted Professional Summary)')}
                </label>
                <textarea
                  rows={2}
                  value={extractedSummary}
                  onChange={(e) => setExtractedSummary(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-[var(--surface)] border border-slate-200 dark:border-[var(--border)] text-slate-800 dark:text-white text-xs focus:outline-none focus:border-[var(--border)] leading-relaxed"
                />
              </div>

              {/* Autocomplete Skill Selector */}
              <div>
                <label className="block text-slate-700 dark:text-slate-300 font-semibold mb-1">
                  {t('cvUpload.skillsLabel', 'Kỹ năng chuyên môn trích xuất (Technical Skills Index)')}
                </label>
                <SkillAutocomplete
                  skills={extractedSkills}
                  onSkillsChange={setExtractedSkills}
                  placeholder={t('cvUpload.skillsPlaceholder', 'Gõ để tìm kiếm và bổ sung kỹ năng (ví dụ: Spring Boot, Docker, React)...')}
                />
              </div>

              <div>
                <label className="block text-slate-700 dark:text-slate-300 font-semibold mb-1">
                  {t('cvUpload.experienceLabel', 'Kinh nghiệm làm việc trích xuất')}
                </label>
                <textarea
                  rows={3}
                  value={extractedExp}
                  onChange={(e) => setExtractedExp(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-[var(--surface)] border border-slate-200 dark:border-[var(--border)] text-slate-800 dark:text-white text-xs focus:outline-none focus:border-[var(--border)] font-sans text-[11px] leading-relaxed"
                />
              </div>
            </div>

            <div className="flex items-center justify-between pt-3 border-t border-slate-200 dark:border-[var(--border)]">
              <button
                type="button"
                onClick={() => setStatus('IDLE')}
                className="text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white flex items-center gap-1.5 transition cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>{t('cvUpload.uploadAnother', 'Tải file khác')}</span>
              </button>

              <button
                type="button"
                disabled={isSaving}
                onClick={handleSaveParsedCV}
                className="px-5 py-2.5 rounded-xl text-xs font-semibold text-white bg-[var(--primary)] hover:bg-[var(--primary)] disabled:opacity-50 transition shadow-md flex items-center gap-1.5 cursor-pointer"
              >
                {isSaving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{isSaving ? 'Đang tải lên...' : t('cvUpload.confirmSave', 'Xác Nhận & Lưu Thư Viện CV')}</span>
                {!isSaving && <ArrowRight className="w-3.5 h-3.5 text-white" />}
              </button>
            </div>
          </div>
        )}

        {/* STEP: FAILED */}
        {status === 'FAILED' && (
          <AnimatedStatus stateKey="FAILED" isError className="py-8 text-center space-y-4">
            <div className="w-12 h-12 mx-auto rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 flex items-center justify-center text-rose-600 dark:text-rose-400">
              <AlertCircle className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <h4 className="text-base font-editorial font-bold text-slate-900 dark:text-white">
                {t('cvUpload.failedTitle', 'Phân Tích Thất Bại')}
              </h4>
              <p className="text-xs text-rose-600 dark:text-rose-400 max-w-md mx-auto">
                {errorMessage || t('cvUpload.failedDesc', 'Định dạng tệp tin hoặc nội dung văn bản không thể nhận diện. Vui lòng kiểm tra lại file.')}
              </p>
            </div>
            <div className="flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={handleRetry}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-white bg-[var(--primary)] hover:bg-[var(--primary)] transition cursor-pointer"
              >
                {t('cvUpload.retry', 'Thử Lại (Retry)')}
              </button>
              <button
                type="button"
                onClick={() => {
                  setStatus('IDLE');
                  setErrorMessage('');
                  setUploadedCv(null);
                }}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 transition cursor-pointer"
              >
                {t('cvUpload.uploadAnother', 'Tải tệp khác')}
              </button>
            </div>
          </AnimatedStatus>
        )}

      </div>
    </AnimatedModalShell>
  );
};
