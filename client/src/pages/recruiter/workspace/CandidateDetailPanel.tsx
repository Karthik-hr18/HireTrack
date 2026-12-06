import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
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
  const canConductInterview = currentUser?.role === 'admin' || currentUser?.role === 'interviewer';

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
            <InterviewGuideSection app={app} onRefresh={onRefresh} />
          )}
          {interviews.length === 0 ? (
            <EmptyState
              icon="📅"
              title="No interviews scheduled"
              description="When a Technical or HR interview is scheduled, it will appear here."
            />
          ) : (
            <div className="interviews-list">
              {interviews.map((iv) => (
                <div key={iv._id} className="interview-card" style={{ borderLeft: `4px solid ${iv.type === 'technical' ? '#4f46e5' : '#10b981'}`, borderRadius: 12, padding: 16, backgroundColor: '#ffffff', border: '1px solid var(--gray-border)', marginBottom: 12 }}>
                  <div className="interview-card__header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                    <span className="interview-card__type" style={{ fontSize: 13, fontWeight: 700, color: iv.type === 'technical' ? 'var(--accent)' : '#059669' }}>
                      {iv.type === 'technical' ? 'Technical Interview Round' : 'HR Culture Round'}
                    </span>
                    <span className={`interview-card__status interview-card__status--${iv.status}`} style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', padding: '2px 8px', borderRadius: 99, backgroundColor: iv.status === 'scheduled' ? 'rgba(79, 70, 229, 0.1)' : 'rgba(16, 185, 129, 0.1)', color: iv.status === 'scheduled' ? 'var(--accent)' : '#059669' }}>
                      {iv.status}
                    </span>
                  </div>

                  <div className="interview-card__detail" style={{ fontSize: 13, color: 'var(--gray-text-primary)', marginBottom: 4 }}>
                    Assigned Interviewer: <strong>{iv.interviewer?.name ?? 'Admin Panel'}</strong>
                  </div>
                  <div className="interview-card__detail" style={{ fontSize: 13, color: 'var(--gray-text-muted)', marginBottom: 12 }}>
                    Scheduled Time: <strong>
                      {new Date(iv.scheduledAt).toLocaleString(undefined, {
                        month: 'short', day: 'numeric', year: 'numeric',
                        hour: '2-digit', minute: '2-digit',
                      })}
                    </strong>
                  </div>

                  {iv.status === 'scheduled' && (
                    canConductInterview ? (
                      <Link
                        to={`/admin/interviews/${iv._id}/conduct`}
                        className="btn-primary-sm"
                        style={{ textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, padding: '6px 14px' }}
                      >
                        Conduct {iv.type === 'technical' ? 'Technical' : 'HR'} Interview &rarr;
                      </Link>
                    ) : (
                      <span className="badge badge-hired" style={{ fontSize: 11, padding: '4px 10px' }}>
                        Interview Scheduled
                      </span>
                    )
                  )}
                </div>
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
          {(isAdmin || isRecruiter) && (
            <>
              <ApplicationScorecardForm
                app={app}
                onRefresh={onRefresh}
              />
              <AiInterviewSummaryPanel
                app={app}
                onRefresh={onRefresh}
              />
            </>
          )}
          {(app.scorecards?.length ?? 0) > 0 && (
            <EmbeddedScorecardList scorecards={app.scorecards ?? []} />
          )}
          {/* Conduct Interview CTA for scheduled interviews */}
          {activeInterview && (
            <div style={{ padding: 16, backgroundColor: 'rgba(79, 70, 229, 0.06)', borderRadius: 14, border: '1px solid rgba(79, 70, 229, 0.18)', marginBottom: 20, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
              <div>
                <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--gray-text-primary)' }}>
                  {activeInterview.type === 'technical' ? 'Technical Interview Scheduled' : 'HR Interview Scheduled'}
                </div>
                <div style={{ fontSize: 12, color: 'var(--gray-text-muted)' }}>
                  {canConductInterview 
                    ? 'Evaluators can conduct the live evaluation and submit the scorecard on the dedicated workspace.'
                    : 'Awaiting assigned interviewer evaluation and scorecard submission.'}
                </div>
              </div>
              {canConductInterview ? (
                <Link 
                  to={`/admin/interviews/${activeInterview._id}/conduct`}
                  className="btn-primary-sm"
                  style={{ textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: 6, whiteSpace: 'nowrap' }}
                >
                  Conduct Interview &rarr;
                </Link>
              ) : (
                <span className="badge badge-hired" style={{ fontSize: 12, padding: '6px 12px' }}>
                  Awaiting Scorecard
                </span>
              )}
            </div>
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
                    <div className="scorecard-card__ratings" style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 12, padding: 12, backgroundColor: 'var(--gray-surface)', borderRadius: 8, border: '1px solid var(--gray-border)' }}>
                      {sc.ratings && typeof sc.ratings === 'object' && Object.keys(sc.ratings).length > 0 && (
                        Object.entries(sc.ratings).map(([key, val]) => (
                          <div key={key} className="scorecard-card__rating-row" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <span style={{ textTransform: 'capitalize', fontWeight: 600 }}>{key.replace(/_/g, ' ')} Score</span>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                              <StarRating value={Number(val) || 0} />
                              <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--gray-text-primary)' }}>{Number(val) || 0}/5</span>
                            </div>
                          </div>
                        ))
                      )}

                      {sc.communication !== undefined && sc.communication !== null && (
                        <div className="scorecard-card__rating-row" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <span style={{ fontWeight: 600 }}>Communication & Soft Skills</span>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <StarRating value={sc.communication} />
                            <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--gray-text-primary)' }}>{sc.communication}/5</span>
                          </div>
                        </div>
                      )}

                      {sc.cultureFit !== undefined && sc.cultureFit !== null && (
                        <div className="scorecard-card__rating-row" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <span style={{ fontWeight: 600 }}>Culture & Team Fit</span>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <StarRating value={sc.cultureFit} />
                            <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--gray-text-primary)' }}>{sc.cultureFit}/5</span>
                          </div>
                        </div>
                      )}

                      {sc.salaryExpectation && (
                        <div className="scorecard-card__rating-row" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <span style={{ fontWeight: 600 }}>Expected Salary</span>
                          <span style={{ fontWeight: 700, color: 'var(--accent)' }}>₹{sc.salaryExpectation.toLocaleString()}</span>
                        </div>
                      )}

                      {sc.salaryOffered && (
                        <div className="scorecard-card__rating-row" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <span style={{ fontWeight: 600 }}>Offered Package</span>
                          <span style={{ fontWeight: 700, color: 'var(--success)' }}>₹{sc.salaryOffered.toLocaleString()}</span>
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

const INTERVIEW_COMPETENCIES = [
  'Technical & Problem Solving',
  'Communication & Articulation',
  'Culture Alignment & Collaboration',
  'Role-Specific Depth'
] as const;

const RECOMMENDATIONS: Array<{ value: ScorecardRecommendation; label: string }> = [
  { value: 'strong_hire', label: 'Strong Hire' },
  { value: 'hire', label: 'Hire' },
  { value: 'no_hire', label: 'No Hire' },
  { value: 'strong_no_hire', label: 'Strong No Hire' }
];

const cardStyle: React.CSSProperties = {
  marginBottom: 16,
  padding: 18,
  border: '1px solid var(--gray-border)',
  borderRadius: 12,
  background: '#fff'
};

const InterviewGuideSection: React.FC<{
  app: DetailApplication;
  onRefresh: () => void;
}> = ({ app, onRefresh }) => {
  const token = localStorage.getItem('token');
  const apiUrl = import.meta.env.VITE_API_URL || '';
  const [guide, setGuide] = useState<InterviewGuide | null>(app.interviewGuide ?? null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setGuide(app.interviewGuide ?? null);
  }, [app._id, app.interviewGuide]);

  const generate = async () => {
    if (!token) return;
    try {
      setLoading(true);
      setError(null);
      const force = guide ? '?force=true' : '';
      const response = await fetch(`${apiUrl}/api/applications/${app._id}/interview-guide${force}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Could not generate the interview guide.');
      setGuide(data.guide as InterviewGuide);
      onRefresh();
    } catch (requestError) {
      setError((requestError as Error).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <section style={cardStyle} aria-labelledby="interview-guide-title">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginBottom: 12 }}>
        <div>
          <h3 id="interview-guide-title" style={{ margin: 0, fontSize: 16 }}>AI Interview Guide</h3>
          <p style={{ margin: '4px 0 0', color: 'var(--gray-text-muted)', fontSize: 12 }}>
            Tailored questions and grading cues are cached on this application.
          </p>
        </div>
        <button type="button" className="btn-primary-sm" onClick={generate} disabled={loading}>
          {loading ? 'Generating…' : guide ? 'Regenerate Guide' : 'Generate Interview Guide'}
        </button>
      </div>

      {error && <p role="alert" style={{ color: 'var(--error)', fontSize: 13 }}>{error}</p>}
      {guide && (
        <>
          {guide.focusAreas.length > 0 && (
            <p style={{ fontSize: 13 }}><strong>Focus areas:</strong> {guide.focusAreas.join(' · ')}</p>
          )}
          <div style={{ display: 'grid', gap: 10 }}>
            {guide.questions.map((question, index) => (
              <article key={question.id} style={{ padding: 14, borderRadius: 9, background: 'var(--gray-surface)', border: '1px solid var(--gray-border)' }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--accent)', marginBottom: 5 }}>
                  {index + 1}. {question.competency}
                </div>
                <p style={{ margin: '0 0 8px', fontWeight: 600, fontSize: 14 }}>{question.question}</p>
                <p style={{ margin: '0 0 10px', fontSize: 12, color: 'var(--gray-text-muted)' }}>
                  <strong>Why this question:</strong> {question.targetReason}
                </p>
                <details>
                  <summary style={{ cursor: 'pointer', fontSize: 12, fontWeight: 700 }}>Show 1 / 3 / 5 rubric cues</summary>
                  <div style={{ display: 'grid', gap: 6, marginTop: 10, fontSize: 12 }}>
                    <p style={{ margin: 0 }}><strong>1 · Weak:</strong> {question.rubricCues.weak_1}</p>
                    <p style={{ margin: 0 }}><strong>3 · Meets bar:</strong> {question.rubricCues.meetsBar_3}</p>
                    <p style={{ margin: 0 }}><strong>5 · Exceptional:</strong> {question.rubricCues.exceptional_5}</p>
                  </div>
                </details>
              </article>
            ))}
          </div>
        </>
      )}
    </section>
  );
};

const ApplicationScorecardForm: React.FC<{
  app: DetailApplication;
  onRefresh: () => void;
}> = ({ app, onRefresh }) => {
  const token = localStorage.getItem('token');
  const apiUrl = import.meta.env.VITE_API_URL || '';
  const [stageName, setStageName] = useState('Technical Interview');
  const [recommendation, setRecommendation] = useState<ScorecardRecommendation>('hire');
  const [criteriaRatings, setCriteriaRatings] = useState(
    INTERVIEW_COMPETENCIES.map((criterion) => ({ criterion, score: '', evidenceNote: '' }))
  );
  const [questionResponses, setQuestionResponses] = useState(
    (app.interviewGuide?.questions ?? []).map((question) => ({
      questionId: question.id,
      question: question.question,
      score: '',
      answerNote: ''
    }))
  );
  const [overallNotes, setOverallNotes] = useState('');
  const [concernsOrGaps, setConcernsOrGaps] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    setQuestionResponses((app.interviewGuide?.questions ?? []).map((question) => ({
      questionId: question.id,
      question: question.question,
      score: '',
      answerNote: ''
    })));
  }, [app._id, app.interviewGuide]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!token) return;
    try {
      setSaving(true);
      setError(null);
      setSaved(false);
      const response = await fetch(`${apiUrl}/api/applications/${app._id}/scorecards`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          stageName,
          overallRecommendation: recommendation,
          criteriaRatings: criteriaRatings.map((item) => ({
            ...item,
            score: Number(item.score)
          })),
          questionResponses: questionResponses
            .filter((item) => item.score !== '')
            .map(({ questionId, score, answerNote }) => ({
              questionId,
              score: Number(score),
              answerNote
            })),
          overallNotes,
          concernsOrGaps
        })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Could not save the scorecard.');
      setSaved(true);
      setOverallNotes('');
      setConcernsOrGaps('');
      setCriteriaRatings(INTERVIEW_COMPETENCIES.map((criterion) => ({ criterion, score: '', evidenceNote: '' })));
      setQuestionResponses((app.interviewGuide?.questions ?? []).map((question) => ({
        questionId: question.id,
        question: question.question,
        score: '',
        answerNote: ''
      })));
      onRefresh();
    } catch (requestError) {
      setError((requestError as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <section style={cardStyle} aria-labelledby="application-scorecard-title">
      <h3 id="application-scorecard-title" style={{ margin: '0 0 14px', fontSize: 16 }}>Candidate Evaluation Scorecard</h3>
      <form onSubmit={submit} style={{ display: 'grid', gap: 14 }}>
        <label style={{ display: 'grid', gap: 5, fontSize: 12, fontWeight: 600 }}>
          Interview stage
          <input value={stageName} onChange={(event) => setStageName(event.target.value)} required minLength={1} />
        </label>
        <label style={{ display: 'grid', gap: 5, fontSize: 12, fontWeight: 600 }}>
          Overall recommendation
          <select value={recommendation} onChange={(event) => setRecommendation(event.target.value as ScorecardRecommendation)}>
            {RECOMMENDATIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select>
        </label>
        <div style={{ display: 'grid', gap: 10 }}>
          <strong style={{ fontSize: 13 }}>Competency ratings</strong>
          {criteriaRatings.map((rating, index) => (
            <div key={rating.criterion} style={{ display: 'grid', gridTemplateColumns: 'minmax(150px, 1fr) 100px 2fr', gap: 8, alignItems: 'center' }}>
              <label htmlFor={`criterion-${index}`} style={{ fontSize: 12 }}>{rating.criterion}</label>
              <select
                id={`criterion-${index}`}
                required
                value={rating.score}
                onChange={(event) => setCriteriaRatings((previous) => previous.map((item, itemIndex) => itemIndex === index ? { ...item, score: event.target.value } : item))}
                aria-label={`${rating.criterion} score`}
              >
                <option value="">Rate 1–5</option>
                {[1, 2, 3, 4, 5].map((score) => <option key={score} value={score}>{score}</option>)}
              </select>
              <input
                value={rating.evidenceNote}
                maxLength={400}
                onChange={(event) => setCriteriaRatings((previous) => previous.map((item, itemIndex) => itemIndex === index ? { ...item, evidenceNote: event.target.value } : item))}
                placeholder="Evidence note (optional)"
                aria-label={`${rating.criterion} evidence note`}
              />
            </div>
          ))}
        </div>
        {questionResponses.length > 0 && (
          <div style={{ display: 'grid', gap: 10 }}>
            <strong style={{ fontSize: 13 }}>Interview question ratings (optional)</strong>
            {questionResponses.map((item, index) => (
              <div key={item.questionId} style={{ display: 'grid', gridTemplateColumns: 'minmax(180px, 1fr) 100px 2fr', gap: 8, alignItems: 'center' }}>
                <label htmlFor={`question-response-${index}`} style={{ fontSize: 12 }}>{item.question}</label>
                <select
                  id={`question-response-${index}`}
                  value={item.score}
                  onChange={(event) => setQuestionResponses((previous) => previous.map((entry, itemIndex) => itemIndex === index ? { ...entry, score: event.target.value } : entry))}
                  aria-label="Question response score"
                >
                  <option value="">Not rated</option>
                  {[1, 2, 3, 4, 5].map((score) => <option key={score} value={score}>{score}</option>)}
                </select>
                <input
                  value={item.answerNote}
                  maxLength={400}
                  onChange={(event) => setQuestionResponses((previous) => previous.map((entry, itemIndex) => itemIndex === index ? { ...entry, answerNote: event.target.value } : entry))}
                  placeholder="Answer evidence (optional)"
                  aria-label="Question answer evidence"
                />
              </div>
            ))}
          </div>
        )}
        <label style={{ display: 'grid', gap: 5, fontSize: 12, fontWeight: 600 }}>
          Overall feedback notes
          <textarea value={overallNotes} onChange={(event) => setOverallNotes(event.target.value)} minLength={10} required rows={4} />
        </label>
        <label style={{ display: 'grid', gap: 5, fontSize: 12, fontWeight: 600 }}>
          Concerns or gaps (optional)
          <textarea value={concernsOrGaps} onChange={(event) => setConcernsOrGaps(event.target.value)} maxLength={600} rows={2} />
        </label>
        {error && <p role="alert" style={{ margin: 0, color: 'var(--error)', fontSize: 13 }}>{error}</p>}
        {saved && <p role="status" style={{ margin: 0, color: 'var(--success)', fontSize: 13 }}>Scorecard saved.</p>}
        <button type="submit" className="btn-primary-sm" disabled={saving}>
          {saving ? 'Saving…' : 'Save Evaluation Scorecard'}
        </button>
      </form>
    </section>
  );
};

const AiInterviewSummaryPanel: React.FC<{
  app: DetailApplication;
  onRefresh: () => void;
}> = ({ app, onRefresh }) => {
  const token = localStorage.getItem('token');
  const apiUrl = import.meta.env.VITE_API_URL || '';
  const [summary, setSummary] = useState<AiInterviewSummary | null>(app.aiInterviewSummary ?? null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const scorecardCount = app.scorecards?.length ?? 0;

  useEffect(() => {
    setSummary(app.aiInterviewSummary ?? null);
  }, [app._id, app.aiInterviewSummary]);

  const draft = async () => {
    if (!token) return;
    try {
      setLoading(true);
      setError(null);
      const force = summary ? '?force=true' : '';
      const response = await fetch(`${apiUrl}/api/applications/${app._id}/interview-summary${force}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Could not draft the interview summary.');
      setSummary(data.summary as AiInterviewSummary);
      onRefresh();
    } catch (requestError) {
      setError((requestError as Error).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <section style={cardStyle} aria-labelledby="ai-interview-summary-title">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
        <h3 id="ai-interview-summary-title" style={{ margin: 0, fontSize: 16 }}>AI Hiring Summary Draft</h3>
        <button type="button" className="btn-primary-sm" onClick={draft} disabled={loading || scorecardCount < 1}>
          {loading ? 'Drafting…' : summary ? 'Regenerate Summary' : 'Draft AI Hiring Summary'}
        </button>
      </div>
      {scorecardCount < 1 && <p style={{ color: 'var(--gray-text-muted)', fontSize: 12 }}>Save at least one evaluation scorecard to draft a summary.</p>}
      {error && <p role="alert" style={{ color: 'var(--error)', fontSize: 13 }}>{error}</p>}
      {summary && (
        <div style={{ marginTop: 14, display: 'grid', gap: 10 }}>
          <p style={{ margin: 0 }}><strong>Executive summary:</strong> {summary.executiveSummary}</p>
          <div>
            <strong style={{ fontSize: 13 }}>Key strengths</strong>
            <ul>{summary.keyStrengths.map((strength, index) => <li key={`${strength}-${index}`}>{strength}</li>)}</ul>
          </div>
          <div>
            <strong style={{ fontSize: 13 }}>Risks and gaps</strong>
            <ul>{summary.risksAndGaps.map((risk, index) => <li key={`${risk}-${index}`}>{risk}</li>)}</ul>
          </div>
          <p style={{ margin: 0 }}><strong>Draft recommendation:</strong> {RECOMMENDATIONS.find((item) => item.value === summary.recommendedDecision)?.label}</p>
          <p style={{ margin: 0 }}><strong>Rationale:</strong> {summary.decisionRationale}</p>
          <p style={{ margin: 0, fontSize: 11, color: 'var(--gray-text-muted)' }}>AI-generated draft for recruiter review; not an automated hiring decision.</p>
        </div>
      )}
    </section>
  );
};

const EmbeddedScorecardList: React.FC<{ scorecards: ApplicationScorecardEntity[] }> = ({ scorecards }) => (
  <section style={cardStyle} aria-labelledby="saved-application-scorecards">
    <h3 id="saved-application-scorecards" style={{ margin: '0 0 12px', fontSize: 16 }}>Saved Evaluations</h3>
    <div style={{ display: 'grid', gap: 10 }}>
      {scorecards.map((scorecard, index) => (
        <article key={scorecard._id ?? `${scorecard.stageName}-${index}`} style={{ padding: 14, borderRadius: 9, background: 'var(--gray-surface)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
            <strong>{scorecard.stageName}</strong>
            <strong>{RECOMMENDATIONS.find((item) => item.value === scorecard.overallRecommendation)?.label}</strong>
          </div>
          <p style={{ fontSize: 12 }}>{scorecard.overallNotes}</p>
          {scorecard.criteriaRatings.map((rating) => (
            <p key={rating.criterion} style={{ fontSize: 12, margin: '5px 0' }}>
              <strong>{rating.criterion}:</strong> {rating.score}/5{rating.evidenceNote ? ` — ${rating.evidenceNote}` : ''}
            </p>
          ))}
          {scorecard.questionResponses.map((rating) => (
            <p key={rating.questionId} style={{ fontSize: 12, margin: '5px 0' }}>
              <strong>Question response:</strong> {rating.score}/5{rating.answerNote ? ` — ${rating.answerNote}` : ''}
            </p>
          ))}
          {scorecard.concernsOrGaps && <p style={{ fontSize: 12 }}><strong>Concerns/gaps:</strong> {scorecard.concernsOrGaps}</p>}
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
