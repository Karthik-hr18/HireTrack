import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  HelpCircle,
  Info,
  Sparkles,
  X,
  XCircle
} from 'lucide-react';
import { createPortal } from 'react-dom';
import { StageBadge } from '../../../components/ui/StageBadge';
import { SkeletonLoader } from '../../../components/ui/SkeletonLoader';
import { EmptyState } from '../../../components/ui/EmptyState';
import { PipelineProgressBar } from './PipelineProgressBar';
import { ActionCard } from './ActionCard';
import { SchedulingCard } from './SchedulingCard';
import { RejectionCard } from './RejectionCard';
import { getNormalizedPdfUrl } from '../../../utils/pdfUtils';
import { PdfViewer } from '../../../components/ui/PdfViewer';
import { renderSourceBadge } from './CandidateRow';
import type {
  AiInterviewSummary,
  ApplicationAiMatching,
  ApplicationScorecardEntity,
  InterviewGuide,
  ScorecardRecommendation
} from '@hiretrack/shared';

// ─── Tab configuration ────────────────────────────────────────────────────────
export type DetailTab =
  | 'overview'
  | 'resume'
  | 'timeline'
  | 'notes'
  | 'interviews'
  | 'scorecards';

const TABS: { key: DetailTab; label: string }[] = [
  { key: 'overview',   label: 'Overview'    },
  { key: 'resume',     label: 'Resume'      },
  { key: 'timeline',   label: 'Timeline'    },
  { key: 'notes',      label: 'Notes'       },
  { key: 'interviews', label: 'Interviews'  },
  { key: 'scorecards', label: 'Scorecards'  },
];

// ─── Data types ───────────────────────────────────────────────────────────────
export interface DetailApplication {
  _id: string;
  stage: string;
  source: string;
  experience: number;
  resumeUrl?: string;
  aiMatching?: ApplicationAiMatching;
  interviewGuide?: InterviewGuide | null;
  scorecards?: ApplicationScorecardEntity[];
  aiInterviewSummary?: AiInterviewSummary | null;
  aiInterviewSummaryStatus?: 'PENDING' | 'COMPLETED' | 'FAILED' | null;
  aiInterviewSummaryError?: string | null;
  phone?: string;
  address?: string;
  country?: string;
  linkedinUrl?: string;
  githubUrl?: string;
  portfolioUrl?: string;
  coverLetter?: string;
  currentCompany?: string;
  currentTitle?: string;
  referrerName?: string;
  referrerEmail?: string;
  referralNotes?: string;
  rejectionReason?: string;
  rejectionNote?: string;
  createdAt: string;
  updatedAt: string;
  candidate: { _id: string; name: string; email: string } | null;
  job: { _id: string; title: string; location: string } | null;
  notes: {
    _id: string;
    text: string;
    createdAt: string;
    author: { _id: string; name: string; role: string } | null;
  }[];
}

export interface TimelineEvent {
  _id: string;
  action: string;
  metadata?: Record<string, unknown>;
  createdAt: string;
  actor: { _id: string; name: string; role: string } | null;
}

export interface Interview {
  _id: string;
  type: 'technical' | 'hr';
  status: 'scheduled' | 'completed' | 'cancelled';
  scheduledAt: string;
  interviewer: { _id: string; name: string; email: string } | null;
}

export interface Scorecard {
  _id: string;
  recommendation: string;
  comments: string;
  ratings?: Record<string, number>;
  communication?: number;
  cultureFit?: number;
  salaryExpectation?: number;
  salaryOffered?: number;
  createdAt: string;
  interview: string;
  submittedBy: { _id: string; name: string; role: string } | null;
}

export interface ApplicationDetail {
  application: DetailApplication;
  timeline: TimelineEvent[];
  interviews: Interview[];
  scorecards: Scorecard[];
}

// ─── Props ────────────────────────────────────────────────────────────────────
interface CandidateDetailPanelProps {
  applicationId: string;
  onDeselect: () => void;
  /** Callback to refresh the candidate list after a write action */
  onRefreshList?: () => void;
  onNext?: () => void;
  onPrevious?: () => void;
  hasNext?: boolean;
  hasPrevious?: boolean;
}

// ─── Component ────────────────────────────────────────────────────────────────
export const CandidateDetailPanel: React.FC<CandidateDetailPanelProps> = ({
  applicationId,
  onDeselect,
  onRefreshList,
  onNext,
  onPrevious,
  hasNext = false,
  hasPrevious = false,
}) => {
  const token = localStorage.getItem('token');
  const userJson = localStorage.getItem('user');
  const currentUser = userJson ? JSON.parse(userJson) : null;
  const isRecruiter = currentUser?.role === 'recruiter';
  const isAdmin = currentUser?.role === 'admin';
  const apiUrl = import.meta.env.VITE_API_URL || '';

  // ── State ────────────────────────────────────────────────────────────────
  const [detail,  setDetail]  = useState<ApplicationDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error,   setError]   = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<DetailTab>('overview');
  /** Controls fade-out before loading new candidate */
  const [fading,  setFading]  = useState(false);

  // Form toggles
  const [actionState, setActionState] = useState<'none' | 'scheduling' | 'rejecting'>('none');
  const [submittingAction, setSubmittingAction] = useState(false);

  // ── Fetch ────────────────────────────────────────────────────────────────
  const fetchDetail = useCallback(async (id: string) => {
    if (!token) return;
    try {
      setError(null);
      const res = await fetch(`${apiUrl}/api/applications/${id}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error('Failed to load candidate profile');
      const data: ApplicationDetail = await res.json();
      setDetail(data);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
      setFading(false);
    }
  }, [token, apiUrl]);

  // ── Re-fetch when candidate changes — with fade transition ───────────────
  useEffect(() => {
    setFading(true);
    setLoading(true);
    setDetail(null);
    setActiveTab('overview'); // always reset to Overview on new selection
    setActionState('none');

    // Small delay to let fade-out render before loading new content
    const t = setTimeout(() => fetchDetail(applicationId), 80);
    return () => clearTimeout(t);
  }, [applicationId, fetchDetail]);

  // ── Advance Stage Logic ──────────────────────────────────────────────────
  const handleAdvance = async () => {
    if (!token || !applicationId) return;
    const snapshot = detail;
    try {
      setSubmittingAction(true);
      setError(null);
      const res = await fetch(`${apiUrl}/api/applications/${applicationId}/advance`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`
        }
      });
      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.message || 'Failed to advance stage');
      }
      await fetchDetail(applicationId);
      onRefreshList?.();
    } catch (err) {
      setDetail(snapshot); // Rollback state snapshot on failure
      setError((err as Error).message);
    } finally {
      setSubmittingAction(false);
    }
  };

  // ── Derived ──────────────────────────────────────────────────────────────
  const app       = detail?.application;
  const name      = app?.candidate?.name  ?? 'Unknown Candidate';
  const jobTitle  = app?.job?.title        ?? 'Unknown Position';
  const jobLoc    = app?.job?.location     ?? '';

  // ── Render: Loading ──────────────────────────────────────────────────────
  if (loading) {
    return (
      <div className={`detail-panel ${fading ? 'detail-panel--fading' : ''}`}>
        <div className="detail-panel__header">
          <SkeletonLoader variant="panel-header" />
        </div>
        <nav className="detail-panel__tabs" aria-label="Candidate sections">
          {TABS.map((t) => (
            <button key={t.key} className="detail-tab" disabled>{t.label}</button>
          ))}
        </nav>
        <div className="detail-panel__content">
          <SkeletonLoader variant="panel-content" count={3} />
        </div>
      </div>
    );
  }

  // ── Render: Error ────────────────────────────────────────────────────────
  if (error || !detail || !detail.application) {
    return (
      <div className="detail-panel">
        <div className="detail-panel__header detail-panel__header--error">
          <button className="detail-panel__back" onClick={onDeselect} aria-label="Back to list">
            ←
          </button>
          <span className="detail-panel__title-area">
            <span className="detail-panel__name" style={{ color: 'var(--error)' }}>
              Profile Not Found
            </span>
          </span>
        </div>
        <div className="detail-panel__content">
          <EmptyState
            icon="⚠️"
            title="Could not load candidate"
            description={error ?? 'Unknown error'}
            action={{ label: 'Retry', onClick: () => { setLoading(true); fetchDetail(applicationId); } }}
          />
        </div>
      </div>
    );
  }

  // ── Render: Loaded ───────────────────────────────────────────────────────
  const appliedDate = app?.createdAt
    ? new Date(app.createdAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
    : '';

  return (
    <div className={`detail-panel ${fading ? 'detail-panel--fading' : ''}`}>

      {/* ── STICKY HEADER ─────────────────────────────────────────────── */}
      <div className="detail-panel__header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <button
            className="detail-panel__back"
            onClick={onDeselect}
            aria-label="Back to candidate list"
            title="Close panel"
          >
            ←
          </button>
          
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <button
              type="button"
              disabled={!hasPrevious}
              onClick={onPrevious}
              style={{
                padding: '4px 8px',
                fontSize: 12,
                fontWeight: 600,
                color: hasPrevious ? 'var(--gray-text-primary)' : 'var(--gray-text-disabled)',
                backgroundColor: 'var(--gray-surface)',
                border: '1px solid var(--gray-border)',
                borderRadius: 6,
                cursor: hasPrevious ? 'pointer' : 'not-allowed',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 2
              }}
              title="Previous Candidate"
            >
              ‹ Prev
            </button>
            <button
              type="button"
              disabled={!hasNext}
              onClick={onNext}
              style={{
                padding: '4px 8px',
                fontSize: 12,
                fontWeight: 600,
                color: hasNext ? 'var(--gray-text-primary)' : 'var(--gray-text-disabled)',
                backgroundColor: 'var(--gray-surface)',
                border: '1px solid var(--gray-border)',
                borderRadius: 6,
                cursor: hasNext ? 'pointer' : 'not-allowed',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 2
              }}
              title="Next Candidate"
            >
              Next ›
            </button>
          </div>
        </div>

        <div className="detail-panel__title-area">
          <div className="detail-panel__name-row">
            <span className="detail-panel__name">{name}</span>
            {app?.stage && <StageBadge stage={app.stage} size="sm" />}
          </div>
          <div className="detail-panel__subtitle">
            Applied for <strong>{jobTitle}</strong>
            {jobLoc && <span className="detail-panel__subtitle-loc"> · {jobLoc}</span>}
          </div>
          <div className="detail-panel__meta-row">
            {app?.source && renderSourceBadge(app.source)}
            {appliedDate && <span className="detail-panel__meta-item">📅 {appliedDate}</span>}
            {app?.experience !== undefined && (
              <span className="detail-panel__meta-item">
                💼 {app.experience === 0 ? 'Fresher' : `${app.experience}yr`}
              </span>
            )}
            {app?.country && (
              <span className="detail-panel__meta-item">📍 {app.country}</span>
            )}
          </div>
        </div>
      </div>

      {/* ── TAB BAR ───────────────────────────────────────────────────── */}
      <nav
        className="detail-panel__tabs"
        aria-label="Candidate detail sections"
        role="tablist"
      >
        {TABS.map(({ key, label }) => (
          <button
            key={key}
            role="tab"
            aria-selected={activeTab === key}
            type="button"
            className={`detail-tab ${activeTab === key ? 'detail-tab--active' : ''}`}
            onClick={() => setActiveTab(key)}
          >
            {label}
          </button>
        ))}
      </nav>

      {/* ── TAB CONTENT (scrollable) ───────────────────────────────────── */}
      <div
        className="detail-panel__content"
        role="tabpanel"
        aria-label={`${activeTab} tab`}
      >
        <TabContent
          tab={activeTab}
          detail={detail}
          isAdmin={isAdmin}
          isRecruiter={isRecruiter}
          actionState={actionState}
          setActionState={setActionState}
          submittingAction={submittingAction}
          onAdvance={handleAdvance}
          onRefresh={() => {
            fetchDetail(applicationId);
            onRefreshList?.();
          }}
        />
      </div>
    </div>
  );
};

// ─── Tab content router ───────────────────────────────────────────────────────
interface AiMatchingAssessmentProps {
  assessment: ApplicationAiMatching;
}

const AiMatchingAssessment: React.FC<AiMatchingAssessmentProps> = ({ assessment }) => {
  const statusDetails = {
    PENDING: {
      label: 'Pending',
      className: 'pending',
      message: 'The assessment has not started yet.'
    },
    PROCESSING: {
      label: 'Processing',
      className: 'processing',
      message: 'The assessment is in progress. Reopen this application to refresh its status.'
    },
    COMPLETED: {
      label: 'Completed',
      className: 'completed',
      message: ''
    },
    FAILED: {
      label: 'Unavailable',
      className: 'failed',
      message: 'The AI assessment could not be completed. Continue reviewing the application and resume.'
    }
  }[assessment.status] ?? {
    label: 'Status unavailable',
    className: 'pending',
    message: 'The assessment status could not be read.'
  };

  const score =
    typeof assessment.score === 'number' &&
    Number.isFinite(assessment.score) &&
    assessment.score >= 0 &&
    assessment.score <= 100
      ? Math.round(assessment.score)
      : null;
  const matchedSkills = Array.isArray(assessment.matchedSkills)
    ? assessment.matchedSkills
        .filter((skill): skill is string => typeof skill === 'string')
        .map((skill) => skill.trim())
        .filter(Boolean)
    : [];
  const missingEvidence = Array.isArray(assessment.missingEvidence)
    ? assessment.missingEvidence
        .filter((item): item is string => typeof item === 'string')
        .map((item) => item.trim())
        .filter(Boolean)
    : [];
  const explanation =
    typeof assessment.explanation === 'string' ? assessment.explanation.trim() : '';
  const hasCompletedDetails =
    score !== null ||
    matchedSkills.length > 0 ||
    missingEvidence.length > 0 ||
    explanation.length > 0;

  return (
    <section className="detail-section ai-match-card" aria-labelledby="ai-match-title">
      <div className="ai-match-card__header">
        <h4 className="detail-section__title" id="ai-match-title">AI candidate match</h4>
        <span className={`ai-match-status ai-match-status--${statusDetails.className}`}>
          {statusDetails.label}
        </span>
      </div>

      {statusDetails.message && (
        <p className="ai-match-card__message" role="status">{statusDetails.message}</p>
      )}

      {assessment.status === 'COMPLETED' && (
        <>
          {!hasCompletedDetails && (
            <p className="ai-match-card__message">
              The assessment completed, but no details are available.
            </p>
          )}
          {score !== null && (
            <div className="ai-match-score">
              <div className="ai-match-score__header">
                <span className="ai-match-score__label">Evidence match score</span>
                <strong>{score}<span className="ai-match-score__out-of"> / 100</span></strong>
              </div>
              <div
                className="ai-match-score__track"
                role="progressbar"
                aria-label="Evidence match score"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={score}
              >
                <span className="ai-match-score__fill" style={{ width: `${score}%` }} />
              </div>
              <p className="ai-match-card__note">
                Reflects resume evidence against identified job requirements; it is not a hiring probability.
              </p>
            </div>
          )}

          {(matchedSkills.length > 0 || missingEvidence.length > 0) && (
            <div className="ai-match-lists">
              {matchedSkills.length > 0 && (
                <div className="ai-match-list ai-match-list--matched">
                  <h5 className="ai-match-list__title">Matched skills</h5>
                  <ul>
                    {matchedSkills.map((skill, index) => <li key={`${skill}-${index}`}>{skill}</li>)}
                  </ul>
                </div>
              )}
              {missingEvidence.length > 0 && (
                <div className="ai-match-list ai-match-list--missing">
                  <h5 className="ai-match-list__title">Missing evidence</h5>
                  <ul>
                    {missingEvidence.map((item, index) => <li key={`${item}-${index}`}>{item}</li>)}
                  </ul>
                </div>
              )}
            </div>
          )}

          {explanation && (
            <div className="ai-match-explanation">
              <h5 className="ai-match-list__title">AI assessment</h5>
              <p>{explanation}</p>
            </div>
          )}
        </>
      )}
    </section>
  );
};

interface TabContentProps {
  tab: DetailTab;
  detail: ApplicationDetail;
  isAdmin: boolean;
  isRecruiter: boolean;
  actionState: 'none' | 'scheduling' | 'rejecting';
  setActionState: (state: 'none' | 'scheduling' | 'rejecting') => void;
  submittingAction: boolean;
  onAdvance: () => Promise<void>;
  onRefresh: () => void;
}

const TabContent: React.FC<TabContentProps> = ({
  tab,
  detail,
  isAdmin,
  isRecruiter,
  actionState,
  setActionState,
  submittingAction,
  onAdvance,
  onRefresh,
}) => {
  const { application: app, timeline, interviews, scorecards } = detail;
  const userJson = localStorage.getItem('user');
  const currentUser = userJson ? JSON.parse(userJson) : null;
  const canConductInterview = currentUser?.role === 'admin' || currentUser?.role === 'recruiter' || currentUser?.role === 'interviewer';

  // Derive active scheduled interview
  const activeInterview = interviews.find((i) => i.status === 'scheduled') ?? null;

  switch (tab) {
    // ── Overview ─────────────────────────────────────────────────────────
    case 'overview':
      return (
        <div className="tab-content tab-content--overview">
          {/* Progress Tracker */}
          <PipelineProgressBar currentStage={app.stage} />

          {/* Action form overrides */}
          {actionState === 'scheduling' && (
            <SchedulingCard
              applicationId={app._id}
              interviewType={app.stage === 'resume_screening' ? 'technical' : 'hr'}
              onCancel={() => setActionState('none')}
              onSuccess={() => {
                setActionState('none');
                onRefresh();
              }}
            />
          )}

          {actionState === 'rejecting' && (
            <RejectionCard
              applicationId={app._id}
              onCancel={() => setActionState('none')}
              onSuccess={() => {
                setActionState('none');
                onRefresh();
              }}
            />
          )}

          {/* Standard CTA actions card */}
          {actionState === 'none' && (
            <ActionCard
              application={app}
              activeInterview={activeInterview}
              isAdmin={isAdmin}
              isRecruiter={isRecruiter}
              onAdvanceClick={onAdvance}
              onRejectClick={() => setActionState('rejecting')}
              onScheduleClick={() => setActionState('scheduling')}
              submittingAction={submittingAction}
            />
          )}

          {(isAdmin || isRecruiter) && app.aiMatching && (
            <AiMatchingAssessment assessment={app.aiMatching} />
          )}

          {/* Candidate Snapshot */}
          <section className="detail-section">
            <h4 className="detail-section__title">Candidate Info</h4>
            <div className="detail-meta-grid">
              <span className="detail-meta-grid__label">Email</span>
              <span className="detail-meta-grid__value">{app.candidate?.email ?? '—'}</span>

              <span className="detail-meta-grid__label">Phone</span>
              <span className="detail-meta-grid__value">{app.phone || '—'}</span>

              {app.address && (
                <>
                  <span className="detail-meta-grid__label">Location</span>
                  <span className="detail-meta-grid__value">{app.address}, {app.country}</span>
                </>
              )}

              {app.currentCompany && (
                <>
                  <span className="detail-meta-grid__label">Current Role</span>
                  <span className="detail-meta-grid__value">{app.currentTitle} at {app.currentCompany}</span>
                </>
              )}

              <span className="detail-meta-grid__label">Source</span>
              <span className="detail-meta-grid__value" style={{ textTransform: 'capitalize' }}>
                {app.source.replace(/_/g, ' ')}
              </span>

              <span className="detail-meta-grid__label">Experience</span>
              <span className="detail-meta-grid__value">
                {app.experience === 0 ? 'Fresher' : `${app.experience} years`}
              </span>
            </div>

            {/* Referrer Details Block if present */}
            {(app.referrerName || app.referrerEmail || app.referralNotes) && (
              <div style={{ marginTop: 14, padding: 14, borderRadius: 10, backgroundColor: '#f0f9ff', border: '1px solid #bae6fd' }}>
                <div style={{ fontSize: 11.5, fontWeight: 800, color: '#0369a1', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: 6 }}>
                  ✨ Employee Referral Endorsement
                </div>
                {app.referrerName && (
                  <div style={{ fontSize: 13, color: '#0f172a', fontWeight: 600, marginBottom: 4 }}>
                    Referred by: {app.referrerName} {app.referrerEmail ? `(${app.referrerEmail})` : ''}
                  </div>
                )}
                {app.referralNotes && (
                  <div style={{ fontSize: 12.5, color: '#334155', fontStyle: 'italic', backgroundColor: '#ffffff', padding: '8px 12px', borderRadius: 6, border: '1px solid #e0f2fe', marginTop: 6 }}>
                    "{app.referralNotes}"
                  </div>
                )}
              </div>
            )}

            {/* Social links */}
            {(app.linkedinUrl || app.githubUrl || app.portfolioUrl) && (
              <div className="detail-links">
                {app.linkedinUrl && (
                  <a href={app.linkedinUrl} target="_blank" rel="noopener noreferrer" className="detail-link-btn">
                    🔗 LinkedIn
                  </a>
                )}
                {app.githubUrl && (
                  <a href={app.githubUrl} target="_blank" rel="noopener noreferrer" className="detail-link-btn">
                    💻 GitHub
                  </a>
                )}
                {app.portfolioUrl && (
                  <a href={app.portfolioUrl} target="_blank" rel="noopener noreferrer" className="detail-link-btn">
                    🌐 Portfolio
                  </a>
                )}
              </div>
            )}

            {/* Cover letter */}
            {app.coverLetter && (
              <div className="detail-cover-letter">
                <span className="detail-meta-grid__label">Cover Letter</span>
                <p className="detail-cover-letter__text">{app.coverLetter}</p>
              </div>
            )}
          </section>
        </div>
      );

    // ── Resume ───────────────────────────────────────────────────────────
    case 'resume':
      return (
        <div className="tab-content tab-content--resume">
          {app.resumeUrl ? (
            <>
              <div className="resume-tab__header">
                <span className="resume-tab__filename">📄 Candidate Resume Portfolio</span>
                <a
                  href={getNormalizedPdfUrl(app.resumeUrl)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="resume-tab__open-link"
                >
                  Open in new tab ↗
                </a>
              </div>
              <div className="resume-tab__viewer" style={{ minHeight: 620 }}>
                <PdfViewer
                  applicationId={app._id}
                  pdfUrl={app.resumeUrl}
                  title={`${app.candidate?.name || 'Candidate'} Resume Portfolio`}
                  height={620}
                />
              </div>
            </>
          ) : (
            <EmptyState
              icon="📄"
              title="No resume uploaded"
              description="This candidate did not upload a resume with their application."
            />
          )}
        </div>
      );

    // ── Timeline ─────────────────────────────────────────────────────────
    case 'timeline':
      return (
        <div className="tab-content tab-content--timeline">
          {timeline.length === 0 ? (
            <EmptyState icon="📋" title="No activity yet" description="Events will appear here as the candidate progresses through the pipeline." />
          ) : (
            <div className="timeline-feed">
              {timeline.map((event) => (
                <div key={event._id} className="timeline-event">
                  <div className="timeline-event__dot" />
                  <div className="timeline-event__body">
                    <div className="timeline-event__action">
                      {formatTimelineEventText(event, app.stage)}
                    </div>
                    <div className="timeline-event__meta">
                      {event.actor?.name ?? 'System'}
                      {event.actor?.role && (
                        <span className="timeline-event__role"> · {event.actor.role}</span>
                      )}
                      <span className="timeline-event__time">
                        {' · '}{formatRelativeDate(event.createdAt)}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      );

    // ── Notes ────────────────────────────────────────────────────────────
    case 'notes':
      return (
        <div className="tab-content tab-content--notes">
          <NotesTabContent app={app} />
        </div>
      );

    // ── Interviews ───────────────────────────────────────────────────────
    case 'interviews': {
      return (
        <div className="tab-content tab-content--interviews">
          {(isAdmin || isRecruiter) && (
            <InterviewGuideSection app={app} />
          )}
          {interviews.length === 0 ? (
            <EmptyState
              icon="📅"
              title="No interviews scheduled"
              description="When a Technical or HR interview is scheduled, it will appear here."
            />
          ) : (
            <div className="pipeline-interviews-list">
              {interviews.map((iv) => (
                <article key={iv._id} className={`pipeline-interview-card pipeline-interview-card--${iv.type}`}>
                  <header className="pipeline-interview-card__header">
                    <span className="pipeline-interview-card__type">
                      {iv.type === 'technical' ? 'Technical Interview Round' : 'HR Culture Round'}
                    </span>
                    <span className={`pipeline-interview-card__status pipeline-interview-card__status--${iv.status}`}>
                      {iv.status}
                    </span>
                  </header>
                  <dl className="pipeline-interview-card__details">
                    <div><dt>Interviewer</dt><dd>{iv.interviewer?.name ?? 'Admin Panel'}</dd></div>
                    <div>
                      <dt>Scheduled</dt>
                      <dd>{new Date(iv.scheduledAt).toLocaleString(undefined, {
                        month: 'short', day: 'numeric', year: 'numeric',
                        hour: '2-digit', minute: '2-digit',
                      })}</dd>
                    </div>
                  </dl>

                  {iv.status === 'scheduled' && (
                    canConductInterview ? (
                      <Link
                        to={`/admin/interviews/${iv._id}/conduct`}
                        className="api-btn pipeline-interview-card__action"
                      >
                        Conduct {iv.type === 'technical' ? 'Technical' : 'HR'} Interview &rarr;
                      </Link>
                    ) : (
                      <span className="badge badge-hired pipeline-interview-card__waiting">
                        Interview Scheduled
                      </span>
                    )
                  )}
                </article>
              ))}
            </div>
          )}
        </div>
      );
    }

    // ── Scorecards ───────────────────────────────────────────────────────
    case 'scorecards': {
      // Sort scorecards chronologically in conduct order (oldest conduct first)
      const sortedScorecards = [...scorecards].sort(
        (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
      );

      return (
        <div className="tab-content tab-content--scorecards">
          {(isAdmin || isRecruiter) && <AiInterviewSummaryPanel app={app} onRefresh={onRefresh} />}
          {(app.scorecards?.length ?? 0) > 0 && (
            <EmbeddedScorecardList scorecards={app.scorecards ?? []} />
          )}
          {/* Conduct Interview CTA for scheduled interviews */}
          {activeInterview && (
            <section className="pipeline-scorecards__scheduled-cta">
              <div className="pipeline-scorecards__scheduled-copy">
                <h3>
                  {activeInterview.type === 'technical' ? 'Technical Interview Scheduled' : 'HR Interview Scheduled'}
                </h3>
                <p>
                  {canConductInterview 
                    ? 'Evaluators can conduct the live evaluation and submit the scorecard on the dedicated workspace.'
                    : 'Awaiting assigned interviewer evaluation and scorecard submission.'}
                </p>
              </div>
              {canConductInterview ? (
                <Link 
                  to={`/admin/interviews/${activeInterview._id}/conduct`}
                  className="api-btn pipeline-scorecards__scheduled-action"
                >
                  Conduct Interview &rarr;
                </Link>
              ) : (
                <span className="badge badge-hired pipeline-scorecards__scheduled-status">
                  Awaiting Scorecard
                </span>
              )}
            </section>
          )}

          {/* Chronological list of submitted scorecards */}
          {sortedScorecards.length === 0 ? (
            <EmptyState
              icon="📋"
              title="No scorecards yet"
              description="Scorecards will appear here once submitted by an evaluator."
            />
          ) : (
            <div className="scorecards-list">
              {sortedScorecards.map((sc, index) => {
                const interview = interviews.find((iv) => (iv._id?.toString() ?? iv._id) === (sc.interview?.toString() ?? sc.interview));
                const isTech = interview?.type === 'technical' || sc.recommendation === 'pass';
                const isHr = interview?.type === 'hr' || sc.recommendation === 'hire';
                
                const roundTitle = isTech 
                  ? 'Technical Evaluation Scorecard' 
                  : isHr 
                  ? 'HR & Culture Evaluation Scorecard' 
                  : 'Evaluation Scorecard';

                const recClass = sc.recommendation === 'hire' || sc.recommendation === 'pass'
                  ? 'scorecard__rec--pass' : 'scorecard__rec--reject';

                return (
                  <div key={sc._id} className="scorecard-card">
                    <div className="scorecard-card__header">
                      <span className="scorecard-card__type">
                        Round {index + 1}: {roundTitle}
                      </span>
                      <span className={`scorecard-card__rec ${recClass}`}>
                        {sc.recommendation.toUpperCase()}
                      </span>
                    </div>
                    <div className="scorecard-card__meta">
                      Submitted by <strong>{sc.submittedBy?.name ?? 'Evaluator'}</strong>
                      {' · '}
                      {new Date(sc.createdAt).toLocaleString(undefined, {
                        month: 'short', day: 'numeric', year: 'numeric',
                        hour: '2-digit', minute: '2-digit'
                      })}
                    </div>

                    {/* Detailed Ratings Breakdown for Technical & HR Scorecards */}
                    <div className="scorecard-card__ratings">
                      {sc.ratings && typeof sc.ratings === 'object' && Object.keys(sc.ratings).length > 0 && (
                        Object.entries(sc.ratings).map(([key, val]) => (
                          <div key={key} className="scorecard-card__rating-row">
                            <span className="scorecard-card__rating-label">{key.replace(/_/g, ' ')} Score</span>
                            <div className="scorecard-card__rating-value-group">
                              <StarRating value={Number(val) || 0} />
                              <span className="scorecard-card__rating-value">{Number(val) || 0}/5</span>
                            </div>
                          </div>
                        ))
                      )}

                      {sc.communication !== undefined && sc.communication !== null && (
                        <div className="scorecard-card__rating-row">
                          <span className="scorecard-card__rating-label">Communication & Soft Skills</span>
                          <div className="scorecard-card__rating-value-group">
                            <StarRating value={sc.communication} />
                            <span className="scorecard-card__rating-value">{sc.communication}/5</span>
                          </div>
                        </div>
                      )}

                      {sc.cultureFit !== undefined && sc.cultureFit !== null && (
                        <div className="scorecard-card__rating-row">
                          <span className="scorecard-card__rating-label">Culture & Team Fit</span>
                          <div className="scorecard-card__rating-value-group">
                            <StarRating value={sc.cultureFit} />
                            <span className="scorecard-card__rating-value">{sc.cultureFit}/5</span>
                          </div>
                        </div>
                      )}

                      {sc.salaryExpectation && (
                        <div className="scorecard-card__rating-row">
                          <span className="scorecard-card__rating-label">Expected Salary</span>
                          <span className="scorecard-card__salary-value">₹{sc.salaryExpectation.toLocaleString()}</span>
                        </div>
                      )}

                      {sc.salaryOffered && (
                        <div className="scorecard-card__rating-row">
                          <span className="scorecard-card__rating-label">Offered Package</span>
                          <span className="scorecard-card__salary-value">₹{sc.salaryOffered.toLocaleString()}</span>
                        </div>
                      )}
                    </div>

                    {sc.comments && (
                      <div className="scorecard-card__comments">
                        <span className="scorecard-card__comments-label">Notes</span>
                        <p>{sc.comments}</p>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      );
    }

    default:
      return null;
  }
};

const RECOMMENDATIONS: Array<{ value: ScorecardRecommendation; label: string }> = [
  { value: 'strong_hire', label: 'Strong Hire' },
  { value: 'hire', label: 'Hire' },
  { value: 'no_hire', label: 'No Hire' },
  { value: 'strong_no_hire', label: 'Strong No Hire' }
];

type RecommendationTone = 'hire' | 'hold' | 'no-hire' | 'neutral';

const getRecommendationPresentation = (value: string): {
  label: string;
  tone: RecommendationTone;
} => {
  const normalized = value.toLowerCase().replace(/[_-]/g, ' ').trim();
  const label = RECOMMENDATIONS.find((item) => item.value === value)?.label
    ?? normalized.replace(/\b\w/g, (letter) => letter.toUpperCase())
    ?? 'Unknown';

  if (normalized === 'hire' || normalized === 'strong hire') {
    return { label, tone: 'hire' };
  }
  if (normalized === 'hold' || normalized === 'maybe') {
    return { label, tone: 'hold' };
  }
  if (normalized === 'no hire' || normalized === 'strong no hire') {
    return { label, tone: 'no-hire' };
  }
  return { label: label || 'Unknown', tone: 'neutral' };
};

const cardStyle: React.CSSProperties = {
  marginBottom: 16,
  padding: 18,
  border: '1px solid var(--gray-border)',
  borderRadius: 12,
  background: '#fff'
};

const InterviewGuideSection: React.FC<{
  app: DetailApplication;
}> = ({ app }) => {
  const guide = app.interviewGuide;
  const [isGuideOpen, setIsGuideOpen] = useState(false);
  const dialogRef = React.useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isGuideOpen) return;

    const previousFocus = document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;
    const previousBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopImmediatePropagation();
        setIsGuideOpen(false);
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    dialogRef.current?.focus();

    return () => {
      window.removeEventListener('keydown', handleKeyDown, true);
      document.body.style.overflow = previousBodyOverflow;
      previousFocus?.focus();
    };
  }, [isGuideOpen]);

  return (
    <>
      <section className="pipeline-interview-guide" aria-label="Interview guide and rubrics">
        {guide ? (
          <button
            type="button"
            className="pipeline-interview-guide__trigger"
            aria-haspopup="dialog"
            aria-expanded={isGuideOpen}
            onClick={() => setIsGuideOpen(true)}
          >
            <span className="pipeline-interview-guide__icon" aria-hidden="true">
              <Sparkles size={17} />
            </span>
            <span className="pipeline-interview-guide__heading">
              <span className="pipeline-interview-guide__heading-title">Interview guide &amp; rubrics</span>
              <span className="pipeline-interview-guide__heading-description">
                Review tailored questions and scoring cues
              </span>
            </span>
            <span className="pipeline-interview-guide__meta">
              <span className="pipeline-interview-guide__badge">AI guide</span>
              <span>
                {guide.questions.length} {guide.questions.length === 1 ? 'question' : 'questions'}
              </span>
            </span>
            <span className="pipeline-interview-guide__action">
              View guide <ChevronRight size={17} aria-hidden="true" />
            </span>
          </button>
        ) : (
          <div className="pipeline-interview-guide__empty">
            <p>The interview guide will appear here after it is generated in the Conduct Interview workspace.</p>
          </div>
        )}
      </section>

      {isGuideOpen && guide && createPortal(
        <div
          className="pipeline-guide-modal-overlay"
          onClick={(event) => {
            if (event.target === event.currentTarget) setIsGuideOpen(false);
          }}
        >
          <div
            ref={dialogRef}
            className="pipeline-guide-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="pipeline-guide-modal-title"
            tabIndex={-1}
          >
            <header className="pipeline-guide-modal__header">
              <div className="pipeline-guide-modal__title-wrap">
                <span className="pipeline-interview-guide__icon" aria-hidden="true">
                  <Sparkles size={17} />
                </span>
                <div>
                  <h3 id="pipeline-guide-modal-title">Interview guide &amp; rubrics</h3>
                  <p>
                    {guide.questions.length} tailored {guide.questions.length === 1 ? 'question' : 'questions'}
                    {guide.focusAreas.length > 0 && ` · ${guide.focusAreas.length} focus areas`}
                  </p>
                </div>
              </div>
              <button
                type="button"
                className="pipeline-guide-modal__close"
                aria-label="Close interview guide"
                onClick={() => setIsGuideOpen(false)}
              >
                <X size={19} aria-hidden="true" />
              </button>
            </header>

            <div className="pipeline-guide-modal__content">
              {guide.focusAreas.length > 0 && (
                <section className="pipeline-interview-guide__focus" aria-label="Interview focus areas">
                  <h4>Focus areas</h4>
                  <div className="pipeline-interview-guide__chips">
                    {guide.focusAreas.map((area) => <span key={area}>{area}</span>)}
                  </div>
                </section>
              )}
              {guide.questions.length > 0 ? (
                <div className="pipeline-interview-guide__questions">
                  {guide.questions.map((question, index) => (
                    <article key={question.id} className="pipeline-interview-guide__question">
                      <div className="pipeline-interview-guide__question-meta">
                        <span className="pipeline-interview-guide__competency">{question.competency}</span>
                        <span>Question {index + 1}</span>
                      </div>
                      <details open={index === 0}>
                        <summary>
                          <span>{question.question}</span>
                          <ChevronDown size={16} className="pipeline-interview-guide__chevron" aria-hidden="true" />
                        </summary>
                        <div className="pipeline-interview-guide__question-body">
                          <p className="pipeline-interview-guide__reason">
                            <Info size={15} aria-hidden="true" />
                            <span><strong>Why this question</strong> {question.targetReason}</span>
                          </p>
                          <details className="pipeline-interview-guide__rubric">
                            <summary>
                              <span>Show 1 / 3 / 5 rubric cues</span>
                              <ChevronDown size={15} aria-hidden="true" />
                            </summary>
                            <div className="pipeline-interview-guide__rubric-grid">
                              <div><h5>1 · Weak</h5><p>{question.rubricCues.weak_1}</p></div>
                              <div><h5>3 · Meets bar</h5><p>{question.rubricCues.meetsBar_3}</p></div>
                              <div><h5>5 · Exceptional</h5><p>{question.rubricCues.exceptional_5}</p></div>
                            </div>
                          </details>
                        </div>
                      </details>
                    </article>
                  ))}
                </div>
              ) : (
                <p className="pipeline-interview-guide__empty">No tailored questions are available for this guide.</p>
              )}
            </div>
          </div>
        </div>,
        document.body
      )}
    </>
  );
};

const AiInterviewSummaryPanel: React.FC<{
  app: DetailApplication;
  onRefresh: () => void;
}> = ({ app, onRefresh }) => {
  const token = localStorage.getItem('token');
  const apiUrl = import.meta.env.VITE_API_URL || '';
  const [summary, setSummary] = useState<AiInterviewSummary | null>(app.aiInterviewSummary ?? null);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const scorecardCount = app.scorecards?.length ?? 0;
  const isSummaryLoading = !summary && (
    generating || app.aiInterviewSummaryStatus === 'PENDING'
  );
  const recommendation = summary
    ? getRecommendationPresentation(summary.recommendedDecision)
    : null;
  const executiveSummary = typeof summary?.executiveSummary === 'string'
    ? summary.executiveSummary.trim()
    : '';
  const strengths = Array.isArray(summary?.keyStrengths)
    ? summary.keyStrengths.filter((item) => typeof item === 'string' && item.trim())
    : [];
  const risks = Array.isArray(summary?.risksAndGaps)
    ? summary.risksAndGaps.filter((item) => typeof item === 'string' && item.trim())
    : [];
  const rationale = typeof summary?.decisionRationale === 'string'
    ? summary.decisionRationale.trim()
    : '';

  useEffect(() => {
    setSummary(app.aiInterviewSummary ?? null);
  }, [app._id, app.aiInterviewSummary]);

  const generate = async () => {
    if (!token) return;
    try {
      setGenerating(true);
      setError(null);
      const response = await fetch(`${apiUrl}/api/applications/${app._id}/interview-summary`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Could not generate the interview summary.');
      setSummary(data.summary as AiInterviewSummary);
      onRefresh();
    } catch (requestError) {
      setError((requestError as Error).message);
    } finally {
      setGenerating(false);
    }
  };

  return (
    <section className="interview-summary" aria-labelledby="ai-interview-summary-title">
      <div className="interview-summary__header">
        <div className="interview-summary__heading">
          <span className="interview-summary__icon" aria-hidden="true">
            <Sparkles size={16} />
          </span>
          <div className="interview-summary__title-copy">
            <h3 id="ai-interview-summary-title">AI Hiring Summary Draft</h3>
            <p>Generated from interview scorecards</p>
          </div>
        </div>
        <span className="interview-summary__badge">AI-generated draft</span>
        {!summary && scorecardCount > 0 && app.aiInterviewSummaryStatus !== 'PENDING' && (
          <button type="button" className="api-btn interview-summary__generate" onClick={generate} disabled={generating}>
            {generating ? 'Drafting summary…' : 'Generate AI summary'}
          </button>
        )}
      </div>
      {error && <p className="interview-summary__error" role="alert">{error}</p>}
      {!summary && app.aiInterviewSummaryStatus === 'FAILED' && (
        <p className="interview-summary__error" role="alert">
          {app.aiInterviewSummaryError || 'The AI summary could not be generated. Select Generate AI summary to retry.'}
        </p>
      )}
      {isSummaryLoading && (
        <div className="interview-summary__skeleton" role="status" aria-label="Generating AI hiring summary" aria-busy="true">
          <span className="interview-summary__skeleton-line interview-summary__skeleton-line--verdict" />
          <span className="interview-summary__skeleton-label" />
          <span className="interview-summary__skeleton-line" />
          <span className="interview-summary__skeleton-line interview-summary__skeleton-line--wide" />
          <span className="interview-summary__skeleton-line interview-summary__skeleton-line--medium" />
          <div className="interview-summary__skeleton-grid" aria-hidden="true">
            <span />
            <span />
          </div>
          <span className="interview-summary__skeleton-line interview-summary__skeleton-line--medium" />
        </div>
      )}
      {!summary && !isSummaryLoading && scorecardCount === 0 && (
        <div className="interview-summary__empty">
          <Sparkles size={18} aria-hidden="true" />
          <p>The AI draft will appear here after an interviewer submits a scorecard.</p>
        </div>
      )}
      {!summary && !isSummaryLoading && scorecardCount > 0 && app.aiInterviewSummaryStatus !== 'FAILED' && (
        <p className="interview-summary__empty">
          Generate a draft from the saved interview scorecards.
        </p>
      )}
      {summary && (
        <div className="interview-summary__content">
          {recommendation && (
            <section className={`interview-summary__verdict interview-summary__verdict--${recommendation.tone}`} aria-labelledby="interview-summary-verdict-label">
              <span className="interview-summary__verdict-icon" aria-hidden="true">
                {recommendation.tone === 'hire' && <CheckCircle2 size={20} />}
                {recommendation.tone === 'hold' && <AlertTriangle size={20} />}
                {recommendation.tone === 'no-hire' && <XCircle size={20} />}
                {recommendation.tone === 'neutral' && <HelpCircle size={20} />}
              </span>
              <div>
                <h4 id="interview-summary-verdict-label" className="interview-summary__eyebrow">Draft recommendation</h4>
                <p className="interview-summary__verdict-label">{recommendation.label}</p>
              </div>
            </section>
          )}

          {executiveSummary && (
            <section className="interview-summary__section interview-summary__section--executive" aria-labelledby="interview-summary-executive-title">
              <h4 id="interview-summary-executive-title" className="interview-summary__eyebrow">Executive summary</h4>
              <p className="interview-summary__body">{executiveSummary}</p>
            </section>
          )}

          {(strengths.length > 0 || risks.length > 0) && (
            <div className="interview-summary__insights">
              {strengths.length > 0 && (
                <section className="interview-summary__insight-card interview-summary__insight-card--strengths" aria-labelledby="interview-summary-strengths-title">
                  <div className="interview-summary__insight-heading">
                    <CheckCircle2 size={18} aria-hidden="true" />
                    <h4 id="interview-summary-strengths-title">Key strengths</h4>
                    <span className="interview-summary__count" aria-label={`${strengths.length} strengths`}>{strengths.length}</span>
                  </div>
                  <ul className="interview-summary__list">
                    {strengths.map((strength, index) => (
                      <li key={`${strength}-${index}`}>
                        <Check size={16} aria-hidden="true" />
                        <span>{strength}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              {risks.length > 0 && (
                <section className="interview-summary__insight-card interview-summary__insight-card--risks" aria-labelledby="interview-summary-risks-title">
                  <div className="interview-summary__insight-heading">
                    <AlertTriangle size={18} aria-hidden="true" />
                    <h4 id="interview-summary-risks-title">Risks and gaps</h4>
                    <span className="interview-summary__count" aria-label={`${risks.length} risks and gaps`}>{risks.length}</span>
                  </div>
                  <ul className="interview-summary__list">
                    {risks.map((risk, index) => (
                      <li key={`${risk}-${index}`}>
                        <AlertCircle size={16} aria-hidden="true" />
                        <span>{risk}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </div>
          )}

          {rationale && (
            <section className="interview-summary__section" aria-labelledby="interview-summary-rationale-title">
              <h4 id="interview-summary-rationale-title" className="interview-summary__eyebrow">Rationale</h4>
              <p className="interview-summary__rationale">{rationale}</p>
            </section>
          )}

          <footer className="interview-summary__footer">
            <Info size={16} aria-hidden="true" />
            <p>AI-generated draft for recruiter review; not an automated hiring decision.</p>
          </footer>
        </div>
      )}
    </section>
  );
};

const EmbeddedScorecardList: React.FC<{ scorecards: ApplicationScorecardEntity[] }> = ({ scorecards }) => (
  <section className="pipeline-scorecards" aria-labelledby="saved-application-scorecards">
    <header className="pipeline-scorecards__header">
      <div>
        <h3 id="saved-application-scorecards">Saved evaluations</h3>
        <p>Interview feedback and competency evidence submitted by the team.</p>
      </div>
      <span className="pipeline-scorecards__count">{scorecards.length}</span>
    </header>
    <div className="pipeline-scorecards__list">
      {scorecards.map((scorecard, index) => (
        <article key={scorecard._id ?? `${scorecard.stageName}-${index}`} className="pipeline-scorecard">
          <header className="pipeline-scorecard__header">
            <h4>{scorecard.stageName}</h4>
            <span className="interview-summary__recommendation">
              {RECOMMENDATIONS.find((item) => item.value === scorecard.overallRecommendation)?.label}
            </span>
          </header>
          <p className="pipeline-scorecard__notes">
            {scorecard.overallNotes || 'No overall feedback notes were provided.'}
          </p>
          {scorecard.criteriaRatings.length > 0 && (
            <section className="pipeline-scorecard__section" aria-label="Competency ratings">
              <h5>Competency ratings</h5>
              <div className="pipeline-scorecard__ratings">
                {scorecard.criteriaRatings.map((rating) => (
                  <div key={rating.criterion} className="pipeline-scorecard__rating">
                    <div className="pipeline-scorecard__rating-heading">
                      <span>{rating.criterion}</span>
                      <strong>{rating.score}<span>/5</span></strong>
                    </div>
                    {rating.evidenceNote && <p>{rating.evidenceNote}</p>}
                  </div>
                ))}
              </div>
            </section>
          )}
          {scorecard.questionResponses.length > 0 && (
            <section className="pipeline-scorecard__section" aria-label="Interview question responses">
              <h5>Question responses</h5>
              <div className="pipeline-scorecard__responses">
                {scorecard.questionResponses.map((response) => (
                  <div key={response.questionId}>
                    <span>Question rating</span>
                    <strong>{response.score}/5</strong>
                    {response.answerNote && <p>{response.answerNote}</p>}
                  </div>
                ))}
              </div>
            </section>
          )}
          {scorecard.concernsOrGaps && (
            <div className="pipeline-scorecard__concerns">
              <h5>Concerns or gaps</h5>
              <p>{scorecard.concernsOrGaps}</p>
            </div>
          )}
        </article>
      ))}
    </div>
  </section>
);



// ─── Notes sub-component (has its own form state) ─────────────────────────────
const NotesTabContent: React.FC<{ app: DetailApplication }> = ({ app }) => {
  const token  = localStorage.getItem('token');
  const apiUrl = import.meta.env.VITE_API_URL || '';

  const [notes,        setNotes]        = useState(app.notes ?? []);
  const [noteText,     setNoteText]     = useState('');
  const [submitting,   setSubmitting]   = useState(false);
  const [noteError,    setNoteError]    = useState<string | null>(null);

  // Keep local notes in sync when app prop changes
  useEffect(() => { setNotes(app.notes ?? []); }, [app._id, app.notes]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteText.trim() || !token) return;
    try {
      setSubmitting(true);
      setNoteError(null);
      const res = await fetch(`${apiUrl}/api/applications/${app._id}/notes`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ text: noteText.trim() }),
      });
      if (!res.ok) {
        const d = await res.json();
        throw new Error(d.message ?? 'Failed to post note');
      }
      const updated = await res.json();
      setNotes(updated.application?.notes ?? notes);
      setNoteText('');
    } catch (err) {
      setNoteError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      {/* Compose */}
      <form className="notes-compose" onSubmit={handleSubmit}>
        <textarea
          className="notes-compose__input"
          placeholder="Write a screening note…"
          value={noteText}
          onChange={(e) => setNoteText(e.target.value)}
          rows={3}
          disabled={submitting}
        />
        {noteError && <p className="notes-compose__error">{noteError}</p>}
        <div className="notes-compose__footer">
          <button
            type="submit"
            className="api-btn notes-compose__submit"
            disabled={submitting || !noteText.trim()}
          >
            {submitting ? 'Posting…' : 'Post Note'}
          </button>
        </div>
      </form>

      {/* Feed */}
      {notes.length === 0 ? (
        <EmptyState
          icon="📝"
          title="No notes yet"
          description="Add your first observation about this candidate above."
        />
      ) : (
        <div className="notes-feed">
          {[...notes].reverse().map((note) => (
            <div key={note._id} className="note-item">
              <div className="note-item__header">
                <span className="note-item__author">{note.author?.name ?? 'You'}</span>
                {note.author?.role && (
                  <span className="note-item__role-badge">{note.author.role}</span>
                )}
                <span className="note-item__time">{formatRelativeDate(note.createdAt)}</span>
              </div>
              <p className="note-item__text">{note.text}</p>
            </div>
          ))}
        </div>
      )}
    </>
  );
};

// ─── Star rating display ──────────────────────────────────────────────────────
const StarRating: React.FC<{ value: number; max?: number }> = ({ value, max = 5 }) => (
  <span className="star-rating" aria-label={`${value} out of ${max}`}>
    {Array.from({ length: max }).map((_, i) => (
      <span key={i} className={i < value ? 'star-rating__star--filled' : 'star-rating__star--empty'}>
        ★
      </span>
    ))}
  </span>
);

// ─── Utilities ────────────────────────────────────────────────────────────────
function formatRelativeDate(dateStr: string): string {
  const ms = Date.now() - new Date(dateStr).getTime();
  const min = Math.floor(ms / 60_000);
  if (min < 2)  return 'just now';
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24)  return `${hr}h ago`;
  const d = Math.floor(hr / 24);
  if (d < 30)   return `${d}d ago`;
  return new Date(dateStr).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function formatTimelineEventText(event: TimelineEvent, currentStage: string): React.ReactNode {
  const meta = (event.metadata || {}) as Record<string, string>;
  const label = meta.to
    ? meta.to.replace(/_/g, ' ').toUpperCase()
    : currentStage.replace(/_/g, ' ').toUpperCase();

  switch (event.action) {
    case 'stage_changed':
      return (
        <span>
          🔄 Stage updated to <strong>{label}</strong>
        </span>
      );
    case 'note_added':
      return (
        <span>
          📝 Posted remark: <em>"{meta.text ? meta.text.substring(0, 50) : ''}..."</em>
        </span>
      );
    case 'interview_scheduled':
      return (
        <span>
          🗓 Interview Scheduled: <strong>{meta.interviewType ? meta.interviewType.toUpperCase() : ''}</strong>
        </span>
      );
    case 'scorecard_submitted':
      return (
        <span>
          📋 Submitted evaluation: <strong>{meta.recommendation ? meta.recommendation.toUpperCase() : ''}</strong>
        </span>
      );
    case 'application_submitted':
      return <span>📄 Application submitted</span>;
    case 'rejected':
      return <span>✗ Application rejected</span>;
    case 'hired':
      return <span>✅ Candidate hired</span>;
    default:
      return <span>{event.action.replace(/_/g, ' ')}</span>;
  }
}
