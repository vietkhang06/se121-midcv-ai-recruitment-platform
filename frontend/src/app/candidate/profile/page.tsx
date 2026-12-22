'use client';

import { confirmChange, requestConfirmation, notifySuccess } from '@/lib/globalFeedback';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  FileText,
  Link2,
  Loader2,
  RefreshCw,
  Settings,
  ShieldCheck,
} from 'lucide-react';
import { AccountProfileCard, profileButton, profilePanel } from '@/components/account/AccountProfileCard';
import { DeactivateAccountSection } from '@/components/common/DeactivateAccountSection';
import { rememberProfileLink, hasProfileLink, clearProfileLink } from '@/lib/navigationIntent';
import { useAuth } from '@/context/AuthContext';
import { useLanguage } from '@/context/LanguageContext';
import {
  beginOAuthLink,
  confirmCandidateCV,
  fetchCandidateCVs,
  fetchCandidateProfile,
  fetchGithubSyncStatus,
  fetchOAuthConnections,
  getAuthUser,
  saveCandidateProfile,
  triggerGithubAnalysis,
  type GithubSyncStatusResponse,
  type OAuthConnectionsState,
} from '@/lib/api';
import { statusLabel } from '@/lib/statusLabels';
import type { CandidateProfile, CV } from '@/types';

type ProviderKey = 'github' | 'google' | 'linkedin';
type ConnectionsLoadState = 'loading' | 'ready' | 'error';
type GithubSyncPhase =
  | 'IDLE'
  | 'SUBMITTING'
  | 'QUEUED'
  | 'RUNNING'
  | 'PROGRESS_ERROR'
  | 'SUCCEEDED'
  | 'NOT_FOUND'
  | 'RATE_LIMITED'
  | 'UNAVAILABLE'
  | 'FAILED';

const OAUTH_CACHE_PREFIX = 'midcv:oauth-connections:';

function readCachedConnections(userId?: string): OAuthConnectionsState | null {
  if (!userId || typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(`${OAUTH_CACHE_PREFIX}${userId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as OAuthConnectionsState;
    if (parsed && parsed.github && parsed.google && parsed.linkedin) return parsed;
    return null;
  } catch {
    return null;
  }
}

function writeCachedConnections(userId: string | undefined, value: OAuthConnectionsState) {
  if (!userId || typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(`${OAUTH_CACHE_PREFIX}${userId}`, JSON.stringify(value));
  } catch { /* ignore storage errors */ }
}

const PROVIDERS: { key: ProviderKey; label: string }[] = [
  { key: 'github', label: 'GitHub' },
  { key: 'google', label: 'Google' },
  { key: 'linkedin', label: 'LinkedIn' },
];

const inputStyle =
  'mt-1.5 min-h-11 w-full rounded-xl border border-[var(--input-border)] bg-[var(--input-bg)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] focus:border-[var(--input-focus-border)] focus-visible:outline-2 focus-visible:outline-[var(--primary)]';

function formatSyncTimestamp(raw?: string | null, vi = true): string | null {
  if (!raw) return null;
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat(vi ? 'vi-VN' : 'en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}

function mapLinkErrorReason(reason: string | null, vi: boolean): string {
  switch (reason) {
    case 'cancelled':
      return vi
        ? 'Bạn đã hủy quá trình liên kết. Phiên đăng nhập hiện tại vẫn được giữ.'
        : 'Linking was cancelled. Your current session remains active.';
    case 'account_conflict':
      return vi
        ? 'Tài khoản nhà cung cấp này đã được liên kết với tài khoản MidCV khác.'
        : 'This provider account is already linked to another MidCV account.';
    case 'email_unverified':
      return vi
        ? 'Email tại nhà cung cấp chưa được xác minh nên không thể liên kết.'
        : 'Provider email is not verified and cannot be linked.';
    case 'provider_unavailable':
      return vi
        ? 'Không thể kết nối nhà cung cấp lúc này. Vui lòng thử lại sau.'
        : 'Provider is temporarily unavailable. Please try again later.';
    default:
      return vi
        ? 'Liên kết tài khoản không hoàn tất. Phiên đăng nhập hiện tại vẫn được giữ.'
        : 'Account linking did not complete. Your current session remains active.';
  }
}

function isValidGithubUrl(value: string): boolean {
  if (!value) return true;
  return /^(?:(?:https?:\/\/)?(?:www\.)?github\.com\/)?[a-z\d](?:[a-z\d-]*[a-z\d])?\/?$/i.test(value);
}

export default function CandidateProfilePage() {
  const { user } = useAuth();
  return <CandidateProfileContent key={user?.id ?? 'anonymous'} />;
}

function CandidateProfileContent() {
  const { user, updateAccountIdentity } = useAuth();
  const { locale } = useLanguage();
  const vi = locale === 'vi';

  const [profile, setProfile] = useState<CandidateProfile>();
  const [fullNameInput, setFullNameInput] = useState('');
  const [phoneInput, setPhoneInput] = useState('');
  const [githubUrlInput, setGithubUrlInput] = useState('');

  const [cv, setCv] = useState<CV>();
  const [confirming, setConfirming] = useState(false);
  const [cvMessage, setCvMessage] = useState<{ error?: boolean; text: string }>();

  // Linked OAuth Accounts state
  const [connections, setConnections] = useState<OAuthConnectionsState | null>(null);
  const [connectionsState, setConnectionsState] = useState<ConnectionsLoadState>('loading');
  const [connectionsRefreshError, setConnectionsRefreshError] = useState(false);
  const [connectionsRevision, setConnectionsRevision] = useState(0);
  const [connectingProvider, setConnectingProvider] = useState<ProviderKey | null>(null);
  const [providerFeedback, setProviderFeedback] = useState<
    Partial<Record<ProviderKey, { error?: boolean; text: string }>>
  >({});

  // Public GitHub URL save & sync state
  const [savingGithubUrl, setSavingGithubUrl] = useState(false);
  const [githubUrlMessage, setGithubUrlMessage] = useState<{ error?: boolean; text: string }>();
  const [syncPhase, setSyncPhase] = useState<GithubSyncPhase>('IDLE');
  const [syncDetail, setSyncDetail] = useState<string>('');
  const [activeJobId, setActiveJobId] = useState<string | null>(null);
  const [syncStatusLoadError, setSyncStatusLoadError] = useState<string | null>(null);
  const [syncStatusRevision, setSyncStatusRevision] = useState(0);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const syncGenerationRef = useRef(0);
  const syncPollTimerRef = useRef<number | null>(null);

  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ error?: boolean; text: string }>();

  const stopSyncPolling = () => {
    if (syncPollTimerRef.current !== null) {
      window.clearTimeout(syncPollTimerRef.current);
      syncPollTimerRef.current = null;
    }
  };

  useEffect(() => () => stopSyncPolling(), []);

  useEffect(() => {
    let active = true;

    void fetchCandidateProfile()
      .then((result) => {
        if (!active) return;
        setProfile(result);
        setFullNameInput(result.fullName || '');
        setPhoneInput(result.phone || '');
        setGithubUrlInput(result.githubUrl || '');
      })
      .catch(() => {
        if (active) setFailed(true);
      });

    void fetchCandidateCVs()
      .then((cvs) => {
        if (active) {
          setCv(cvs.find((item) => item.isDefault) ?? cvs[0]);
        }
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [attempt]);

  useEffect(() => {
    let active = true;
    const currentUserId = user?.id;
    void fetchOAuthConnections()
      .then((result) => {
        if (!active) return;
        setConnections(result);
        writeCachedConnections(currentUserId, result);
        setConnectionsState('ready');
        setConnectionsRefreshError(false);
      })
      .catch(() => {
        if (!active) return;
        const cached = readCachedConnections(currentUserId);
        if (cached) {
          setConnections((prev) => prev ?? cached);
          setConnectionsState('ready');
        } else {
          setConnectionsState((prevState) => (prevState === 'ready' ? 'ready' : 'error'));
        }
        setConnectionsRefreshError(true);
      });
    return () => {
      active = false;
    };
  }, [connectionsRevision, attempt, user?.id]);

  // Initial / retry GitHub sync status check (isolated from OAuth connections)
  useEffect(() => {
    let active = true;
    const generation = syncGenerationRef.current;

    const applyStatusSnapshot = (snapshot: GithubSyncStatusResponse) => {
      if (!active || syncGenerationRef.current !== generation) return;
      setSyncStatusLoadError(null);
      if (snapshot.syncStatus === 'SYNCED' || snapshot.syncStatus === 'AVAILABLE') {
        setLastSyncedAt(snapshot.syncedAt ?? null);
      }
      if (snapshot.jobState === 'QUEUED') {
        if (snapshot.jobId) setActiveJobId(snapshot.jobId);
        setSyncPhase('QUEUED');
        setSyncDetail(vi ? 'Tác vụ đang chờ xử lý trong hàng đợi.' : 'Task is queued for processing.');
      } else if (snapshot.jobState === 'RUNNING') {
        if (snapshot.jobId) setActiveJobId(snapshot.jobId);
        setSyncPhase('RUNNING');
        setSyncDetail(vi ? 'Đang đồng bộ dữ liệu GitHub công khai…' : 'Syncing public GitHub data…');
      }
    };

    void fetchGithubSyncStatus()
      .then(applyStatusSnapshot)
      .catch((err: unknown) => {
        if (!active || syncGenerationRef.current !== generation) return;
        setSyncStatusLoadError(
          err instanceof Error
            ? err.message
            : vi
              ? 'Không thể đọc tiến độ đồng bộ GitHub.'
              : 'Could not read GitHub sync status.',
        );
      });

    return () => {
      active = false;
    };
  }, [attempt, syncStatusRevision, vi]);

  // Handle OAuth callback query params: reload backend status & attach feedback to the exact provider row
  useEffect(() => {
    if (!user?.id) return;
    const userId = user.id;
    const timer = window.setTimeout(() => {
      const url = new URL(window.location.href);
      const rawProvider = url.searchParams.get('provider');
      const provider: ProviderKey | null =
        rawProvider === 'github' || rawProvider === 'google' || rawProvider === 'linkedin'
          ? rawProvider
          : null;
      const isLinkedCallback = url.searchParams.get('linked') === '1';
      const isErrorCallback = url.searchParams.get('linkError') === '1';
      const reason = url.searchParams.get('reason');
      const hadPending = hasProfileLink(userId);

      if (provider && (isLinkedCallback || isErrorCallback)) {
        clearProfileLink();
        setConnectionsRevision((value) => value + 1);
        if (isErrorCallback) {
          setProviderFeedback((prev) => ({
            ...prev,
            [provider]: { error: true, text: mapLinkErrorReason(reason, vi) },
          }));
        } else {
          setProviderFeedback((prev) => ({
            ...prev,
            [provider]: {
              text: vi
                ? 'Đã cập nhật trạng thái liên kết từ nhà cung cấp.'
                : 'Connection status refreshed from provider.',
            },
          }));
        }
      } else if (hadPending) {
        clearProfileLink();
      }

      if (url.searchParams.has('linked') || url.searchParams.has('linkError') || url.searchParams.has('provider') || url.searchParams.has('reason')) {
        url.searchParams.delete('linked');
        url.searchParams.delete('provider');
        url.searchParams.delete('linkError');
        url.searchParams.delete('reason');
        window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, [user?.id, vi]);

  useEffect(() => {
    const handlePageShow = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      clearProfileLink();
      setConnectingProvider(null);
      setConnectionsRevision((value) => value + 1);
    };
    window.addEventListener('pageshow', handlePageShow);
    return () => window.removeEventListener('pageshow', handlePageShow);
  }, []);

  if (!profile) {
    return (
      <main className="mx-auto max-w-xl px-4 py-16 text-center">
        {failed ? (
          <div className={profilePanel}>
            <p role="alert" className="text-sm text-[var(--danger)]">
              {vi ? 'Không thể tải thông tin cá nhân.' : 'Could not load your personal information.'}
            </p>
            <button
              type="button"
              className={`${profileButton} mt-3`}
              onClick={() => {
                setFailed(false);
                setAttempt((value) => value + 1);
              }}
            >
              {vi ? 'Thử lại' : 'Retry'}
            </button>
          </div>
        ) : (
          <p role="status" className="text-sm text-[var(--text-secondary)]">
            {vi ? 'Đang tải thông tin cá nhân…' : 'Loading personal information…'}
          </p>
        )}
      </main>
    );
  }

  const normalizedOriginalName = (profile.fullName || '').trim();
  const normalizedOriginalPhone = (profile.phone || '').trim();
  const normalizedNextName = fullNameInput.trim();
  const normalizedNextPhone = phoneInput.trim();
  const hasBasicChanges =
    normalizedNextName !== normalizedOriginalName ||
    normalizedNextPhone !== normalizedOriginalPhone;

  const savedGithubUrl = (profile.githubUrl || '').trim();
  const draftGithubUrl = githubUrlInput.trim();
  const hasUnsavedGithubUrl = draftGithubUrl !== savedGithubUrl;
  const isSyncBusy =
    syncPhase === 'SUBMITTING' ||
    syncPhase === 'QUEUED' ||
    syncPhase === 'RUNNING' ||
    syncPhase === 'PROGRESS_ERROR';
  const canTriggerGithubSync = Boolean(savedGithubUrl) && !hasUnsavedGithubUrl && !isSyncBusy && !savingGithubUrl;

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!profile || saving || connectingProvider !== null || !hasBasicChanges) return;

    if (!normalizedNextName) {
      setMessage({
        error: true,
        text: vi ? 'Vui lòng nhập họ và tên.' : 'Enter your full name.',
      });
      return;
    }

    if (!await confirmChange(vi ? 'Lưu thay đổi thông tin cá nhân?' : 'Save personal information changes?')) return;
    setSaving(true);
    setMessage(undefined);

    try {
      const result = await saveCandidateProfile({
        ...profile,
        fullName: normalizedNextName,
        phone: normalizedNextPhone,
      });

      notifySuccess(vi ? 'Đã lưu thông tin cá nhân.' : 'Personal information saved.');
      setProfile(result);
      setFullNameInput(result.fullName || normalizedNextName);
      setPhoneInput(result.phone ?? normalizedNextPhone);

      updateAccountIdentity({
        fullName: result.fullName || normalizedNextName,
      });

      setMessage({
        text: vi ? 'Đã lưu thông tin cá nhân.' : 'Personal information saved.',
      });
    } catch {
      setMessage({
        error: true,
        text: vi
          ? 'Không thể lưu thông tin. Nội dung đã nhập vẫn được giữ lại, vui lòng thử lại.'
          : 'Could not save your changes. Your input has been preserved; please try again.',
      });
    } finally {
      setSaving(false);
    }
  }

  async function saveGithubUrl() {
    if (!profile || savingGithubUrl || !hasUnsavedGithubUrl) return;
    if (!isValidGithubUrl(draftGithubUrl)) {
      setGithubUrlMessage({
        error: true,
        text: vi
          ? 'URL GitHub chưa đúng định dạng (ví dụ: https://github.com/username).'
          : 'Invalid GitHub URL (e.g. https://github.com/username).',
      });
      return;
    }

    if (!await confirmChange(vi ? 'Lưu thay đổi URL GitHub?' : 'Save GitHub URL changes?')) return;
    setSavingGithubUrl(true);
    setGithubUrlMessage(undefined);
    stopSyncPolling();
    syncGenerationRef.current += 1;
    setSyncPhase('IDLE');
    setSyncDetail('');

    try {
      const result = await saveCandidateProfile({
        ...profile,
        githubUrl: draftGithubUrl,
      });
      notifySuccess(vi ? 'Đã cập nhật URL GitHub.' : 'GitHub URL updated.');
      setProfile(result);
      setGithubUrlInput(result.githubUrl || draftGithubUrl);
      setGithubUrlMessage({
        text: draftGithubUrl
          ? vi
            ? 'Đã lưu URL GitHub. Bạn có thể bấm “Đồng bộ GitHub” bên dưới.'
            : 'GitHub URL saved. You can now run “Sync GitHub”.'
          : vi
            ? 'Đã xóa URL GitHub.'
            : 'GitHub URL removed.',
      });
    } catch {
      setGithubUrlMessage({
        error: true,
        text: vi ? 'Không thể lưu URL GitHub. Vui lòng thử lại.' : 'Could not save GitHub URL.',
      });
    } finally {
      setSavingGithubUrl(false);
    }
  }

  async function connect(provider: ProviderKey) {
    if (!user?.id || connectingProvider !== null || saving) return;
    setConnectingProvider(provider);
    setProviderFeedback((prev) => ({ ...prev, [provider]: undefined }));

    try {
      rememberProfileLink(user.id, provider);
      const authorizationUrl = await beginOAuthLink(provider);
      if (getAuthUser()?.id !== user.id) {
        clearProfileLink();
        setConnectingProvider(null);
        return;
      }
      window.location.assign(authorizationUrl);
    } catch (err: unknown) {
      clearProfileLink();
      setConnectingProvider(null);
      setProviderFeedback((prev) => ({
        ...prev,
        [provider]: {
          error: true,
          text:
            err instanceof Error && err.message
              ? err.message
              : vi
                ? 'Không thể mở trang liên kết với nhà cung cấp này.'
                : 'Could not open provider linking page.',
        },
      }));
    }
  }

  const interpretCompletedSync = (snapshot: GithubSyncStatusResponse) => {
    const status = (snapshot.syncStatus || '').toUpperCase();
    if (status === 'SYNCED' || status === 'AVAILABLE') {
      setSyncPhase('SUCCEEDED');
      setLastSyncedAt(snapshot.syncedAt ?? new Date().toISOString());
      setSyncDetail(
        vi
          ? 'Dữ liệu GitHub công khai đã được cập nhật cho hồ sơ ứng viên.'
          : 'Public GitHub data has been updated for your candidate profile.',
      );
      return;
    }
    if (status === 'NOT_FOUND') {
      setSyncPhase('NOT_FOUND');
      setSyncDetail(
        vi
          ? 'Không tìm thấy tài khoản GitHub công khai theo URL đã lưu.'
          : 'No public GitHub account was found for the saved URL.',
      );
      return;
    }
    if (status === 'RATE_LIMITED') {
      setSyncPhase('RATE_LIMITED');
      setSyncDetail(
        vi
          ? 'GitHub đang giới hạn tần suất truy vấn. Vui lòng thử lại sau.'
          : 'GitHub rate limit reached. Please try again later.',
      );
      return;
    }
    setSyncPhase('UNAVAILABLE');
    setSyncDetail(
      vi
        ? 'GitHub hiện không khả dụng hoặc chưa thể thu thập dữ liệu công khai.'
        : 'GitHub is currently unavailable or public data could not be retrieved.',
    );
  };

  const pollGithubJob = async (jobId: string, generation: number, attempts = 0) => {
    if (syncGenerationRef.current !== generation) return;
    if (attempts >= 45) {
      setSyncPhase('PROGRESS_ERROR');
      setSyncDetail(
        vi
          ? 'Chưa kiểm tra được tiến độ do quá thời gian chờ.'
          : 'Could not check progress due to timeout.',
      );
      return;
    }

    try {
      const snapshot = await fetchGithubSyncStatus(jobId);
      if (syncGenerationRef.current !== generation) return;

      if (snapshot.jobState === 'QUEUED') {
        setSyncPhase('QUEUED');
        setSyncDetail(vi ? 'Đang chờ xử lý' : 'Queued for processing');
        syncPollTimerRef.current = window.setTimeout(() => void pollGithubJob(jobId, generation, attempts + 1), 2000);
        return;
      }

      if (snapshot.jobState === 'RUNNING') {
        setSyncPhase('RUNNING');
        setSyncDetail(vi ? 'Đang đồng bộ' : 'Syncing');
        syncPollTimerRef.current = window.setTimeout(() => void pollGithubJob(jobId, generation, attempts + 1), 2000);
        return;
      }

      if (snapshot.jobState === 'SUCCEEDED') {
        interpretCompletedSync(snapshot);
        return;
      }

      if (snapshot.jobState === 'FAILED') {
        setSyncPhase('FAILED');
        setSyncDetail(
          snapshot.errorMessage ||
            (vi ? 'Đồng bộ thất bại.' : 'Sync failed.'),
        );
        return;
      }

      syncPollTimerRef.current = window.setTimeout(() => void pollGithubJob(jobId, generation, attempts + 1), 2000);
    } catch {
      if (syncGenerationRef.current !== generation) return;
      setSyncPhase('PROGRESS_ERROR');
      setSyncDetail(
        vi
          ? 'Chưa kiểm tra được tiến độ. Tác vụ có thể vẫn đang chạy.'
          : 'Could not check progress. The task may still be running.',
      );
    }
  };

  async function syncGitHub() {
    if (!canTriggerGithubSync) return;
    stopSyncPolling();
    const generation = ++syncGenerationRef.current;

    setSyncStatusLoadError(null);
    setActiveJobId(null);
    setSyncPhase('SUBMITTING');
    setSyncDetail(vi ? 'Đang gửi yêu cầu…' : 'Sending request…');

    try {
      const res = await triggerGithubAnalysis();
      if (syncGenerationRef.current !== generation) return;

      if (res.status === 'QUEUED' && res.jobId) {
        setActiveJobId(res.jobId);
        setSyncPhase('QUEUED');
        setSyncDetail(vi ? 'Đang chờ xử lý' : 'Queued for processing');
        syncPollTimerRef.current = window.setTimeout(() => void pollGithubJob(res.jobId!, generation, 0), 1500);
        return;
      }

      if (res.status === 'COMPLETED') {
        const snapshot = await fetchGithubSyncStatus().catch(() => null);
        if (syncGenerationRef.current !== generation) return;
        if (snapshot) {
          interpretCompletedSync(snapshot);
        } else {
          setSyncPhase('SUCCEEDED');
          setSyncDetail(vi ? 'Đồng bộ thành công.' : 'Sync completed.');
        }
        return;
      }

      setSyncPhase('QUEUED');
      setSyncDetail(vi ? 'Đang chờ xử lý' : 'Waiting for processing');
    } catch (err: unknown) {
      if (syncGenerationRef.current !== generation) return;
      setSyncPhase('FAILED');
      setSyncDetail(
        err instanceof Error
          ? err.message
          : vi
            ? 'Không thể gửi yêu cầu đồng bộ GitHub. Vui lòng thử lại.'
            : 'Could not start GitHub sync. Please try again.',
      );
    }
  }

  function retryCheckProgress() {
    if (!activeJobId) {
      setSyncStatusLoadError(null);
      setSyncStatusRevision((v) => v + 1);
      return;
    }
    stopSyncPolling();
    const generation = syncGenerationRef.current;
    setSyncPhase('QUEUED');
    setSyncDetail(vi ? 'Đang kiểm tra lại tiến độ…' : 'Checking progress…');
    void pollGithubJob(activeJobId, generation, 0);
  }

  async function confirmCv() {
    if (!cv) return;
    if (!await requestConfirmation({ title: vi ? 'Xác nhận CV này?' : 'Confirm this CV?', variant: 'warning' })) return;
    setConfirming(true);
    setCvMessage(undefined);
    try {
      const result = await confirmCandidateCV(cv.id);
      notifySuccess(vi ? 'Đã xác nhận CV.' : 'CV confirmed.');
      if (result?.status !== 'CONFIRMED') {
        throw new Error('CV confirmation did not complete.');
      }
      setCv({ ...cv, status: result.status });
      setCvMessage({
        text: vi ? 'Hồ sơ đã được xác nhận thành công.' : 'CV confirmed.',
      });
    } catch {
      setCvMessage({
        error: true,
        text: vi
          ? 'Không thể xác nhận CV. Kiểm tra lại nội dung CV.'
          : 'Could not confirm the CV. Review its content.',
      });
    } finally {
      setConfirming(false);
    }
  }

  const githubConnection = connections?.github;
  const formattedLastSync = formatSyncTimestamp(lastSyncedAt, vi);

  return (
    <main className="mx-auto w-full max-w-6xl space-y-6 px-4 py-7 sm:px-6 sm:py-10">
      <header className="space-y-2">
        <Link
          href="/candidate"
          className="inline-flex items-center gap-2 text-sm font-semibold text-[var(--primary)] dark:text-blue-400 hover:underline"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          <span>{vi ? 'Trang ứng viên' : 'Candidate dashboard'}</span>
        </Link>

        <h1 className="text-2xl font-bold text-[var(--heading)] sm:text-3xl">
          {vi ? 'Thông tin cá nhân' : 'Personal information'}
        </h1>
        <p className="text-sm text-[var(--text-secondary)]">
          {vi
            ? 'Cập nhật thông tin liên hệ cơ bản dùng cho tài khoản của bạn. Nội dung nghề nghiệp được quản lý trong Thư viện CV.'
            : 'Manage your basic contact information. Career details and skills are managed in your CV library.'}
        </p>
      </header>

      <div className="grid min-w-0 items-start gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        {/* Left Column: Basic Form + Linked Accounts + GitHub Sync */}
        <div className="min-w-0 space-y-6">
          {/* 1. Basic Personal Information Form */}
          <form className={`${profilePanel} space-y-5`} onSubmit={save}>
            <h2 className="text-lg font-bold text-[var(--heading)]">
              {vi ? 'Thông tin cơ bản' : 'Basic information'}
            </h2>

            <fieldset disabled={saving || connectingProvider !== null} className="min-w-0 space-y-4">
              <label className="block text-sm font-medium text-[var(--heading)]">
                <span>{vi ? 'Họ và tên' : 'Full name'} *</span>
                <input
                  type="text"
                  name="fullName"
                  autoComplete="name"
                  required
                  maxLength={255}
                  className={inputStyle}
                  value={fullNameInput}
                  onChange={(event) => setFullNameInput(event.target.value)}
                />
              </label>

              <label className="block text-sm font-medium text-[var(--heading)]">
                <span>
                  {vi ? 'Số điện thoại' : 'Phone number'}{' '}
                  <span className="font-normal text-[var(--text-secondary)]">
                    ({vi ? 'tùy chọn' : 'optional'})
                  </span>
                </span>
                <input
                  type="tel"
                  name="phone"
                  autoComplete="tel"
                  maxLength={30}
                  placeholder={vi ? 'Nhập số điện thoại liên hệ' : 'Enter contact phone number'}
                  className={inputStyle}
                  value={phoneInput}
                  onChange={(event) => setPhoneInput(event.target.value)}
                />
              </label>

              <label className="block text-sm font-medium text-[var(--heading)]">
                <span>Email</span>
                <input
                  type="email"
                  readOnly
                  className={`${inputStyle} bg-[var(--surface-secondary)] text-[var(--text-secondary)] cursor-not-allowed`}
                  value={profile.email || user?.email || ''}
                />
              </label>
            </fieldset>

            <div className="flex flex-wrap items-center gap-3 border-t border-[var(--border-subtle)] pt-4">
              <button
                type="submit"
                disabled={!hasBasicChanges || saving || connectingProvider !== null}
                className="min-h-11 rounded-xl bg-[var(--primary)] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[var(--primary-hover)] disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
              >
                {saving
                  ? vi
                    ? 'Đang lưu…'
                    : 'Saving…'
                  : vi
                    ? 'Lưu thay đổi'
                    : 'Save changes'}
              </button>

              {message && (
                <p
                  role={message.error ? 'alert' : 'status'}
                  className={`text-sm font-medium ${
                    message.error ? 'text-[var(--danger)]' : 'text-[var(--success)]'
                  }`}
                >
                  {message.text}
                </p>
              )}
            </div>
          </form>

          {/* 2A. Linked Accounts (3 separate rows) */}
          <section className={`${profilePanel} space-y-4`} aria-labelledby="linked-accounts-heading">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 id="linked-accounts-heading" className="text-lg font-bold text-[var(--heading)]">
                  {vi ? 'Tài khoản liên kết' : 'Linked accounts'}
                </h2>
                <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                  {vi
                    ? 'Liên kết nhà cung cấp để đăng nhập nhanh hoặc xác minh quyền sở hữu tài khoản GitHub.'
                    : 'Link providers for quick sign-in or to verify ownership of your GitHub account.'}
                </p>
              </div>
              {(connectionsState === 'error' || connectionsRefreshError) && (
                <div className="flex items-center gap-2 text-xs">
                  <span className="font-medium text-[var(--warning)]">
                    {connections !== null
                      ? vi
                        ? 'Chưa cập nhật được trạng thái mới nhất.'
                        : 'Could not refresh latest status.'
                      : vi
                        ? 'Không tải được trạng thái liên kết.'
                        : 'Could not load connection status.'}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      if (connections === null) setConnectionsState('loading');
                      setConnectionsRefreshError(false);
                      setConnectionsRevision((v) => v + 1);
                    }}
                    className="inline-flex items-center gap-1 font-semibold text-[var(--primary)] dark:text-blue-400 underline cursor-pointer"
                  >
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{vi ? 'Thử lại' : 'Retry'}</span>
                  </button>
                </div>
              )}
            </div>

            <div className="divide-y divide-[var(--border-subtle)] rounded-xl border border-[var(--border)] bg-[var(--surface)]">
              {PROVIDERS.map(({ key, label }) => {
                const info = connections?.[key];
                const hasConfirmedSnapshot = connections !== null;
                const isConnected = hasConfirmedSnapshot && Boolean(info?.connected);
                const isUnconfigured = hasConfirmedSnapshot && info?.configured === false && !isConnected;
                const accountIdentity =
                  key === 'github'
                    ? info?.login
                      ? `@${info.login}`
                      : null
                    : info?.email || info?.login || null;
                const feedback = providerFeedback[key];
                const isBusy = connectingProvider === key;

                return (
                  <div key={key} className="p-4 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <Link2 className="h-4 w-4 text-[var(--primary)] dark:text-blue-400 shrink-0" aria-hidden="true" />
                          <span className="text-sm font-semibold text-[var(--heading)]">{label}</span>

                          {!hasConfirmedSnapshot && connectionsState === 'loading' ? (
                            <span className="inline-flex items-center gap-1 rounded-lg bg-[var(--surface-secondary)] px-2.5 py-0.5 text-xs font-medium text-[var(--text-secondary)]">
                              <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                              <span>{vi ? 'Đang tải' : 'Loading'}</span>
                            </span>
                          ) : !hasConfirmedSnapshot ? (
                            <span className="inline-flex items-center gap-1 rounded-lg bg-[var(--warning-bg)] px-2.5 py-0.5 text-xs font-medium text-[var(--warning)]">
                              <AlertCircle className="h-3 w-3" aria-hidden="true" />
                              <span>{vi ? 'Chưa xác định' : 'Unknown'}</span>
                            </span>
                          ) : isUnconfigured ? (
                            <span className="inline-flex items-center gap-1 rounded-lg bg-[var(--surface-secondary)] px-2.5 py-0.5 text-xs font-medium text-[var(--text-secondary)]">
                              <AlertCircle className="h-3 w-3" aria-hidden="true" />
                              <span>{vi ? 'Chưa khả dụng' : 'Unavailable'}</span>
                            </span>
                          ) : isConnected ? (
                            <span className="inline-flex items-center gap-1 rounded-lg bg-[var(--success-bg)] px-2.5 py-0.5 text-xs font-semibold text-[var(--success)]">
                              <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                              <span>
                                {vi ? 'Đã liên kết' : 'Linked'}
                                {accountIdentity ? ` · ${accountIdentity}` : ''}
                              </span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-lg bg-[var(--surface-secondary)] px-2.5 py-0.5 text-xs font-medium text-[var(--text-secondary)]">
                              <Clock className="h-3 w-3" aria-hidden="true" />
                              <span>{vi ? 'Chưa liên kết' : 'Not linked'}</span>
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {!hasConfirmedSnapshot && connectionsState === 'error' ? (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setConnectionsState('loading');
                                setConnectionsRefreshError(false);
                                setConnectionsRevision((v) => v + 1);
                              }}
                              className="inline-flex items-center gap-1 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs font-semibold text-[var(--heading)] hover:bg-[var(--primary-light)] cursor-pointer"
                            >
                              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>{vi ? 'Thử lại' : 'Retry'}</span>
                            </button>
                            <button
                              type="button"
                              disabled={connectingProvider !== null || saving}
                              onClick={() => void connect(key)}
                              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--primary)] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[var(--primary-hover)] transition-colors cursor-pointer disabled:opacity-50"
                            >
                              {isBusy && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
                              <span>{vi ? 'Mở liên kết' : 'Open link'}</span>
                            </button>
                          </>
                        ) : hasConfirmedSnapshot && !isUnconfigured ? (
                          <button
                            type="button"
                            disabled={connectingProvider !== null || saving}
                            onClick={() => void connect(key)}
                            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                              isConnected
                                ? 'border border-[var(--border)] bg-[var(--surface)] text-[var(--heading)] hover:bg-[var(--primary-light)] hover:text-[var(--primary-hover)]'
                                : 'bg-[var(--primary)] text-white hover:bg-[var(--primary-hover)]'
                            }`}
                          >
                            {isBusy && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
                            <span>
                              {isConnected
                                ? vi
                                  ? 'Kết nối lại'
                                  : 'Reconnect'
                                : vi
                                  ? 'Liên kết'
                                  : 'Link'}
                            </span>
                          </button>
                        ) : null}
                      </div>
                    </div>

                    {feedback && (
                      <p
                        role={feedback.error ? 'alert' : 'status'}
                        className={`text-xs font-medium ${
                          feedback.error ? 'text-[var(--danger)]' : 'text-[var(--success)]'
                        }`}
                      >
                        {feedback.text}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          {/* 2B. Public GitHub Data Sync */}
          <section className={`${profilePanel} space-y-4`} aria-labelledby="github-sync-heading">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 id="github-sync-heading" className="text-lg font-bold text-[var(--heading)]">
                  {vi ? 'Đồng bộ dữ liệu GitHub' : 'GitHub data sync'}
                </h2>
                <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                  {vi
                    ? 'Cập nhật dữ liệu GitHub công khai phục vụ hồ sơ ứng viên'
                    : 'Update public GitHub data for your candidate profile'}
                </p>
              </div>

              {/* Separate OAuth ownership status pill */}
              <span
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold ${
                  connections === null
                    ? 'bg-[var(--warning-bg)] text-[var(--warning)]'
                    : githubConnection?.ownershipVerified
                      ? 'bg-[var(--success-bg)] text-[var(--success)]'
                      : 'bg-[var(--surface-secondary)] text-[var(--text-secondary)]'
                }`}
              >
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  {connections === null
                    ? vi
                      ? 'Xác minh OAuth: Chưa xác định'
                      : 'OAuth verification: Unknown'
                    : githubConnection?.ownershipVerified
                      ? vi
                        ? `Đã xác minh qua OAuth${githubConnection.login ? ` (@${githubConnection.login})` : ''}`
                        : `Verified via OAuth${githubConnection.login ? ` (@${githubConnection.login})` : ''}`
                      : vi
                        ? 'Chưa xác minh sở hữu qua OAuth'
                        : 'Ownership not verified via OAuth'}
                </span>
              </span>
            </div>

            {syncStatusLoadError && (
              <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--danger)]/35 bg-[var(--danger-bg)] px-3.5 py-2.5 text-xs font-medium text-[var(--danger)]">
                <span>{syncStatusLoadError}</span>
                <button
                  type="button"
                  onClick={() => {
                    setSyncStatusLoadError(null);
                    setSyncStatusRevision((v) => v + 1);
                  }}
                  className="inline-flex items-center gap-1 font-semibold underline cursor-pointer"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{vi ? 'Thử lại' : 'Retry'}</span>
                </button>
              </div>
            )}

            <div className="space-y-2">
              <label htmlFor="candidate-github-url" className="block text-sm font-medium text-[var(--heading)]">
                {vi ? 'URL GitHub công khai' : 'Public GitHub URL'}
              </label>
              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  id="candidate-github-url"
                  name="githubUrl"
                  type="url"
                  className={`${inputStyle} mt-0 flex-1`}
                  value={githubUrlInput}
                  disabled={savingGithubUrl || isSyncBusy}
                  placeholder="https://github.com/username"
                  onChange={(event) => {
                    stopSyncPolling();
                    syncGenerationRef.current += 1;
                    setGithubUrlInput(event.target.value);
                    setGithubUrlMessage(undefined);
                    if (syncPhase !== 'IDLE') {
                      setSyncPhase('IDLE');
                      setSyncDetail('');
                    }
                  }}
                />
                <button
                  type="button"
                  disabled={!hasUnsavedGithubUrl || savingGithubUrl || isSyncBusy}
                  onClick={() => void saveGithubUrl()}
                  className="min-h-11 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-2 text-xs font-semibold text-[var(--heading)] hover:bg-[var(--primary-light)] hover:text-[var(--primary-hover)] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer shrink-0"
                >
                  {savingGithubUrl
                    ? vi
                      ? 'Đang lưu URL…'
                      : 'Saving URL…'
                    : vi
                      ? 'Lưu URL'
                      : 'Save URL'}
                </button>
              </div>
              {githubUrlMessage && (
                <p
                  role={githubUrlMessage.error ? 'alert' : 'status'}
                  className={`text-xs font-medium ${
                    githubUrlMessage.error ? 'text-[var(--danger)]' : 'text-[var(--success)]'
                  }`}
                >
                  {githubUrlMessage.text}
                </p>
              )}
              <p className="text-xs text-[var(--text-secondary)]">
                {savedGithubUrl ? (
                  <>
                    {vi ? 'URL đang lưu: ' : 'Saved URL: '}
                    <span className="font-medium text-[var(--text-primary)]">{savedGithubUrl}</span>
                  </>
                ) : vi ? (
                  'Chưa có URL GitHub được lưu.'
                ) : (
                  'No GitHub URL saved yet.'
                )}
              </p>
            </div>

            {(!savedGithubUrl || hasUnsavedGithubUrl) && (
              <p className="rounded-xl border border-[var(--warning)]/30 bg-[var(--warning-bg)] px-3.5 py-2.5 text-xs font-medium text-[var(--warning)]">
                {!savedGithubUrl
                  ? vi
                    ? 'Nhập và bấm “Lưu URL” để bật nút Đồng bộ GitHub.'
                    : 'Enter and click “Save URL” to enable GitHub sync.'
                  : vi
                    ? 'Bạn vừa thay đổi URL GitHub. Hãy bấm “Lưu URL” trước khi đồng bộ.'
                    : 'You modified the GitHub URL. Click “Save URL” before syncing.'}
              </p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] pt-4">
              <button
                type="button"
                id="btn-sync-github"
                disabled={!canTriggerGithubSync}
                onClick={() => void syncGitHub()}
                className="inline-flex items-center gap-2 rounded-xl bg-[var(--primary)] px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[var(--primary-hover)] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                {isSyncBusy ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <RefreshCw className="h-4 w-4" aria-hidden="true" />
                )}
                <span>
                  {syncPhase === 'SUBMITTING'
                    ? vi
                      ? 'Đang gửi yêu cầu…'
                      : 'Sending request…'
                    : syncPhase === 'QUEUED'
                      ? vi
                        ? 'Đang chờ xử lý'
                        : 'Queued'
                      : syncPhase === 'RUNNING'
                        ? vi
                          ? 'Đang đồng bộ'
                          : 'Syncing'
                        : vi
                          ? 'Đồng bộ GitHub'
                          : 'Sync GitHub'}
                </span>
              </button>

              {formattedLastSync && (
                <span className="text-xs text-[var(--text-secondary)]">
                  {vi ? `Đồng bộ thành công gần nhất: ${formattedLastSync}` : `Last successful sync: ${formattedLastSync}`}
                </span>
              )}
            </div>

            {syncPhase !== 'IDLE' && (
              <div
                role={
                  syncPhase === 'FAILED' ||
                  syncPhase === 'PROGRESS_ERROR' ||
                  syncPhase === 'NOT_FOUND' ||
                  syncPhase === 'RATE_LIMITED' ||
                  syncPhase === 'UNAVAILABLE'
                    ? 'alert'
                    : 'status'
                }
                className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
                  syncPhase === 'SUCCEEDED'
                    ? 'border-[var(--success)]/30 bg-[var(--success-bg)] text-[var(--success)]'
                    : syncPhase === 'QUEUED' || syncPhase === 'RUNNING' || syncPhase === 'SUBMITTING'
                      ? 'border-[var(--border)] bg-[var(--primary-light)] text-[var(--primary-hover)] dark:text-blue-300'
                      : syncPhase === 'PROGRESS_ERROR' ||
                          syncPhase === 'NOT_FOUND' ||
                          syncPhase === 'RATE_LIMITED' ||
                          syncPhase === 'UNAVAILABLE'
                        ? 'border-[var(--warning)]/40 bg-[var(--warning-bg)] text-[var(--warning)]'
                        : 'border-[var(--danger)]/40 bg-[var(--danger-bg)] text-[var(--danger)]'
                }`}
              >
                <div className="flex items-start gap-2">
                  {syncPhase === 'SUCCEEDED' ? (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  ) : syncPhase === 'QUEUED' || syncPhase === 'RUNNING' || syncPhase === 'SUBMITTING' ? (
                    <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />
                  ) : (
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  )}
                  <span>
                    {syncPhase === 'SUCCEEDED'
                      ? `${vi ? 'Đồng bộ thành công' : 'Sync succeeded'}${syncDetail ? ` — ${syncDetail}` : ''}`
                      : syncPhase === 'PROGRESS_ERROR'
                        ? `${vi ? 'Chưa kiểm tra được tiến độ' : 'Could not check progress'}${syncDetail ? ` — ${syncDetail}` : ''}`
                        : syncPhase === 'FAILED'
                          ? `${vi ? 'Đồng bộ thất bại' : 'Sync failed'}${syncDetail ? ` — ${syncDetail}` : ''}`
                          : syncDetail}
                  </span>
                </div>

                {syncPhase === 'PROGRESS_ERROR' && (
                  <button
                    type="button"
                    onClick={retryCheckProgress}
                    className="inline-flex items-center gap-1 rounded-lg border border-[var(--warning)]/40 bg-[var(--surface)] px-2.5 py-1 text-xs font-semibold text-[var(--heading)] hover:bg-[var(--primary-light)] cursor-pointer"
                  >
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{vi ? 'Kiểm tra lại tiến độ' : 'Check progress again'}</span>
                  </button>
                )}
              </div>
            )}
          </section>
        </div>

        {/* Right Sidebar */}
        <aside className="grid min-w-0 gap-5">
          <AccountProfileCard
            name={profile.fullName || user?.fullName || (vi ? 'Ứng viên' : 'Candidate')}
            email={profile.email || user?.email}
            headline={profile.headline}
          />

          <section className={`${profilePanel} space-y-3`}>
            <div className="flex items-center gap-2">
              <FileText className="h-4 w-4 text-[var(--primary)] dark:text-blue-400" aria-hidden="true" />
              <h2 className="font-bold text-[var(--heading)]">
                {vi ? 'Thư viện CV' : 'CV library'}
              </h2>
            </div>

            {cv && (
              <p className="break-words text-sm text-[var(--text-secondary)]">
                {cv.title} · {statusLabel(cv.status, locale)}
              </p>
            )}

            <div className="flex flex-wrap gap-2">
              <Link href="/candidate/cvs" className={profileButton}>
                {vi ? 'Mở Thư viện CV' : 'Open CV library'}
              </Link>

              {cv?.status === 'DRAFT' && (
                <button
                  type="button"
                  className={profileButton}
                  disabled={confirming}
                  onClick={() => void confirmCv()}
                >
                  {confirming
                    ? vi
                      ? 'Đang xác nhận…'
                      : 'Confirming…'
                    : vi
                      ? 'Xác nhận hồ sơ'
                      : 'Confirm CV'}
                </button>
              )}
            </div>

            {cvMessage && (
              <p
                className={`text-sm ${
                  cvMessage.error ? 'text-[var(--danger)]' : 'text-[var(--success)]'
                }`}
                role={cvMessage.error ? 'alert' : 'status'}
              >
                {cvMessage.text}
              </p>
            )}
          </section>

          <section className={`${profilePanel} space-y-3`}>
            <div className="flex items-center gap-2">
              <Settings className="h-4 w-4 text-[var(--primary)] dark:text-blue-400" aria-hidden="true" />
              <h2 className="font-bold text-[var(--heading)]">
                {vi ? 'Cài đặt tài khoản' : 'Account settings'}
              </h2>
            </div>
            <p className="text-xs text-[var(--text-secondary)]">
              {vi
                ? 'Đổi mật khẩu, thiết lập thông báo email và quản lý tùy chọn tìm việc.'
                : 'Change password, email alerts, and job preference settings.'}
            </p>
            <Link href="/candidate/account" className={profileButton}>
              {vi ? 'Mở Cài đặt tài khoản' : 'Open Account settings'}
            </Link>
          </section>
        </aside>
      </div>

      <DeactivateAccountSection />

      <Link
        href="/help"
        className="inline-flex min-h-10 items-center text-sm font-semibold text-[var(--primary)] underline sm:hidden"
      >
        {vi ? 'Trợ giúp' : 'Help'}
      </Link>
    </main>
  );
}
