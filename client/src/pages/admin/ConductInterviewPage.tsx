import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { 
  ArrowLeft, ArrowRight, FileText, Calendar, Star,
  Check, CheckCircle2, AlertCircle, Sparkles, Send, Award, Clock,
  ChevronDown, Circle, Info, Mail
} from 'lucide-react';

import { PdfViewerModal } from '../../components/ui/PdfViewerModal';
import { SchedulingCard } from '../recruiter/workspace/SchedulingCard';
import type { AiInterviewSummary, InterviewGuide, ScorecardRecommendation } from '@hiretrack/shared';

const INTERVIEW_COMPETENCIES = [
  'Technical & Problem Solving',
  'Communication & Articulation',
  'Culture Alignment & Collaboration',
  'Role-Specific Depth'
] as const;

const SCORECARD_RECOMMENDATIONS: Array<{ value: ScorecardRecommendation; label: string }> = [
  { value: 'strong_hire', label: 'Strong Hire' },
  { value: 'hire', label: 'Hire' },
  { value: 'no_hire', label: 'No Hire' },
  { value: 'strong_no_hire', label: 'Strong No Hire' }
];

const RATING_LABELS = ['Weak', 'Below bar', 'Meets bar', 'Strong', 'Exceptional'];

interface InterviewStepHeadingProps {
  number: number;
  title: string;
  description: string;
  badge?: React.ReactNode;
  trailing?: React.ReactNode;
}

const InterviewStepHeading: React.FC<InterviewStepHeadingProps> = ({
  number,
  title,
  description,
  badge,
  trailing
}) => (
  <div className="conduct-step__heading">
    <span className="conduct-step__number" aria-hidden="true">{number}</span>
    <div className="conduct-step__copy">
      <div className="conduct-step__title-row">
        <h2>{title}</h2>
        {badge}
      </div>
      <p>{description}</p>
    </div>
    {trailing && <div className="conduct-step__trailing">{trailing}</div>}
  </div>
);

interface InterviewRecord {
  _id: string;
  type?: 'technical' | 'hr';
  scheduledAt?: string;
  status?: string;
  name?: string;
  email?: string;
  title?: string;
  location?: string;
  interviewer?: { name?: string; email?: string };
  candidate?: { name?: string; email?: string };
  job?: { title?: string; location?: string; description?: string; requirements?: string };
  application?: {
    _id?: string;
    candidate?: { name?: string; email?: string };
    job?: { title?: string; location?: string; description?: string; requirements?: string };
    resumeUrl?: string;
    coverLetter?: string;
    experience?: number;
    phone?: string;
    country?: string;
    address?: string;
    linkedinUrl?: string;
    githubUrl?: string;
    portfolioUrl?: string;
    currentCompany?: string;
    currentTitle?: string;
    interviewGuide?: InterviewGuide | null;
    aiInterviewSummary?: AiInterviewSummary | null;
  };
}

export const ConductInterviewPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const token = localStorage.getItem('token');
  const apiUrl = import.meta.env.VITE_API_URL || '';

  // Interview & Application Data
  const [interview, setInterview] = useState<InterviewRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [previewPdfUrl, setPreviewPdfUrl] = useState<string | null>(null);

  // Scorecard Evaluation Form State
  const [overallRecommendation, setOverallRecommendation] = useState<ScorecardRecommendation>('hire');
  const [criteriaRatings, setCriteriaRatings] = useState(
    INTERVIEW_COMPETENCIES.map((criterion) => ({ criterion, score: 4, evidenceNote: '' }))
  );
  const [overallNotes, setOverallNotes] = useState('');
  const [concernsOrGaps, setConcernsOrGaps] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState(false);
  const [showHrScheduler, setShowHrScheduler] = useState(false);
  const [guide, setGuide] = useState<InterviewGuide | null>(null);
  const [guideLoading, setGuideLoading] = useState(false);
  const [guideError, setGuideError] = useState<string | null>(null);
  const [activeGuideQuestionIndex, setActiveGuideQuestionIndex] = useState(0);
  const [questionResponses, setQuestionResponses] = useState<Array<{
    questionId: string;
    question: string;
    score: number | '';
    answerNote: string;
  }>>([]);
  const [submittedSummary, setSubmittedSummary] = useState<AiInterviewSummary | null>(null);
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const [summaryRetrying, setSummaryRetrying] = useState(false);

  useEffect(() => {
    if (!token) {
      navigate('/login');
      return;
    }

    const userJson = localStorage.getItem('user');
    const user = userJson ? JSON.parse(userJson) : null;
    if (user?.role !== 'admin' && user?.role !== 'recruiter') {
      setError('Only recruiters and administrators can conduct interview evaluations.');
      setLoading(false);
      return;
    }

    const fetchInterview = async () => {
      try {
        setLoading(true);
        setError(null);

        // Retrieve assigned interviews list to match current interview id
        const res = await fetch(`${apiUrl}/api/interviews/mine`, {
          headers: { Authorization: `Bearer ${token}` }
        });

        if (!res.ok) {
          throw new Error('Failed to load interview details');
        }

        const list: InterviewRecord[] = await res.json();
        const found = list.find((item: InterviewRecord) => item._id === id || item.application?._id === id);

        if (found) {
          setInterview(found);
          setGuide(found.application?.interviewGuide ?? null);
        } else {
          // If not found in mine, try fetching candidate application profile directly
          const appRes = await fetch(`${apiUrl}/api/applications/${id}`, {
            headers: { Authorization: `Bearer ${token}` }
          });
          if (appRes.ok) {
            const appData = await appRes.json();
            const schedInt = appData.interviews?.find((i: InterviewRecord) => i.status === 'scheduled');
            if (schedInt) {
              setInterview({
                _id: schedInt._id,
                type: schedInt.type || 'technical',
                scheduledAt: schedInt.scheduledAt,
                application: appData.application
              });
              setGuide(appData.application?.interviewGuide ?? null);
            } else {
              throw new Error('No scheduled interview found for this candidate profile.');
            }
          } else {
            throw new Error('Interview not found or you are not authorized.');
          }
        }
      } catch (err) {
        setError((err as Error).message);
      } finally {
        setLoading(false);
      }
    };

    fetchInterview();
  }, [id, token, apiUrl, navigate]);

  useEffect(() => {
    setQuestionResponses((guide?.questions ?? []).map((question) => ({
      questionId: question.id,
      question: question.question,
      score: '',
      answerNote: ''
    })));
  }, [guide]);

  const handleGenerateGuide = async () => {
    const applicationId = interview?.application?._id;
    if (!applicationId || !token) {
      setGuideError('The interview is not linked to an application.');
      return;
    }

    try {
      setGuideLoading(true);
      setGuideError(null);
      const force = guide ? '?force=true' : '';
      const response = await fetch(`${apiUrl}/api/applications/${applicationId}/interview-guide${force}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Could not generate the interview guide.');
      setGuide(data.guide as InterviewGuide);
    } catch (requestError) {
      setGuideError((requestError as Error).message);
    } finally {
      setGuideLoading(false);
    }
  };

  const handleRetrySummary = async () => {
    const applicationId = interview?.application?._id;
    if (!applicationId || !token) return;
    try {
      setSummaryRetrying(true);
      setSummaryError(null);
      const response = await fetch(`${apiUrl}/api/applications/${applicationId}/interview-summary?force=true`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Could not draft the interview summary.');
      setSubmittedSummary(data.summary as AiInterviewSummary);
    } catch (requestError) {
      setSummaryError((requestError as Error).message);
    } finally {
      setSummaryRetrying(false);
    }
  };

  const handleSubmitScorecard = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!interview || !token) return;

    if (!overallNotes.trim()) {
      setError('Please provide detailed interviewer feedback notes.');
      return;
    }

    try {
      setSubmitting(true);
      setError(null);

      const targetInterviewId = interview._id;
      const response = await fetch(`${apiUrl}/api/interviews/${targetInterviewId}/scorecard`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          stageName: isTech ? 'Technical Interview' : 'HR Interview',
          overallRecommendation,
          criteriaRatings,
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

      if (!response.ok) {
        const errData = await response.json();
        throw new Error(errData.message || 'Failed to submit interview scorecard.');
      }

      const result = await response.json();
      setSubmittedSummary(result.aiInterviewSummary ?? null);
      setSummaryError(result.summaryError ?? null);
      setSuccess(true);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="conduct-workspace" aria-busy="true">
        <header className="conduct-header">
          <div className="conduct-header__inner">
            <div className="conduct-skeleton conduct-skeleton--title" />
            <div className="conduct-skeleton conduct-skeleton--pill" />
          </div>
        </header>
        <main className="conduct-page__main">
          <div className="conduct-layout">
            <aside className="conduct-sidebar">
              <div className="conduct-skeleton-card">
                <div className="conduct-skeleton conduct-skeleton--avatar" />
                <div className="conduct-skeleton conduct-skeleton--line" />
                <div className="conduct-skeleton conduct-skeleton--line" />
                <div className="conduct-skeleton conduct-skeleton--button" />
              </div>
            </aside>
            <div className="conduct-form">
              {[1, 2, 3].map((step) => (
                <div className="conduct-skeleton-card" key={step}>
                  <div className="conduct-skeleton conduct-skeleton--line" />
                  <div className="conduct-skeleton conduct-skeleton--line" />
                  <div className="conduct-skeleton conduct-skeleton--line" />
                </div>
              ))}
            </div>
          </div>
        </main>
      </div>
    );
  }

  if (error || !interview) {
    return (
      <div className="conduct-workspace">
        <div className="conduct-error">
          <AlertCircle size={32} aria-hidden="true" />
          <h1>Interview Conduct Workspace Error</h1>
          <p>{error || 'Unable to access interview session.'}</p>
          <button 
            type="button" 
            onClick={() => navigate('/recruiter/candidates')}
            className="api-btn"
          >
            Return to Candidate Pipeline
          </button>
        </div>
      </div>
    );
  }

  const app = interview.application;
  const candidate = (app?.candidate || interview.candidate) as { name?: string; email?: string } | undefined;
  const job = (app?.job || interview.job) as { title?: string; location?: string; description?: string; requirements?: string } | undefined;
  const isTech = interview.type === 'technical';
  const activeGuideQuestionIndexSafe = guide?.questions.length
    ? Math.min(activeGuideQuestionIndex, guide.questions.length - 1)
    : 0;
  const activeGuideQuestion = guide?.questions[activeGuideQuestionIndexSafe];
  const activeQuestionResponse = activeGuideQuestion
    ? questionResponses.find((response) => response.questionId === activeGuideQuestion.id)
    : undefined;
  const progressSections = [
    { label: 'Candidate details', complete: Boolean(candidate?.name && job?.title) },
    { label: 'Interview guide', complete: Boolean(guide) },
    {
      label: 'Competency ratings',
      complete: criteriaRatings.length > 0 && criteriaRatings.every((rating) => rating.score >= 1 && rating.score <= 5)
    },
    { label: 'Recommendation', complete: Boolean(overallRecommendation) },
    { label: 'Feedback notes', complete: overallNotes.trim().length >= 10 }
  ];
  const completedSectionCount = progressSections.filter((section) => section.complete).length;
  const averageRating = criteriaRatings.length > 0
    ? (criteriaRatings.reduce((total, rating) => total + rating.score, 0) / criteriaRatings.length).toFixed(1)
    : '0.0';

  if (success) {
    return (
      <>
        {/* Dimmed overlay backdrop */}
        <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(15, 23, 42, 0.5)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
          <div style={{ maxWidth: 520, width: '100%', backgroundColor: '#ffffff', border: '1px solid var(--gray-border)', borderRadius: 16, padding: 32, boxShadow: '0 24px 64px rgba(15, 23, 42, 0.2)', position: 'relative' }}>

            {/* Show inline HR scheduling form */}
            {showHrScheduler ? (
              <div>
                <h3 style={{ fontSize: 18, fontWeight: 800, color: 'var(--gray-text-primary)', marginBottom: 16 }}>
                  <Calendar size={18} aria-hidden="true" /> Schedule HR Interview for {candidate?.name}
                </h3>
                <SchedulingCard
                  applicationId={app?._id || id || ''}
                  interviewType="hr"
                  onCancel={() => setShowHrScheduler(false)}
                  onSuccess={() => {
                    navigate('/recruiter/candidates');
                  }}
                />
              </div>
            ) : (
              <div style={{ textAlign: 'center' }}>
                <CheckCircle2 size={48} aria-hidden="true" style={{ color: 'var(--success)', margin: '0 auto 16px' }} />
                <h2 style={{ fontSize: 22, fontWeight: 800, color: 'var(--gray-text-primary)', marginBottom: 8 }}>
                  Scorecard Submitted!
                </h2>
                <p style={{ fontSize: 14, color: 'var(--gray-text-muted)', marginBottom: 24 }}>
                  Evaluation for <strong>{candidate?.name}</strong> has been saved.
                </p>

                {submittedSummary ? (
                  <section style={{ textAlign: 'left', backgroundColor: '#f8fafc', border: '1px solid var(--gray-border)', borderRadius: 12, padding: 16, marginBottom: 20 }}>
                    <h3 style={{ margin: '0 0 10px', fontSize: 16 }}>AI Hiring Summary Draft</h3>
                    <p style={{ margin: '0 0 10px', fontSize: 13 }}>{submittedSummary.executiveSummary}</p>
                    <p style={{ margin: '0 0 8px', fontSize: 13 }}><strong>Recommendation:</strong> {submittedSummary.recommendedDecision.split('_').join(' ')}</p>
                    <p style={{ margin: '0 0 8px', fontSize: 13 }}><strong>Key strengths:</strong> {submittedSummary.keyStrengths.join('; ') || 'None identified'}</p>
                    <p style={{ margin: '0 0 8px', fontSize: 13 }}><strong>Risks and gaps:</strong> {submittedSummary.risksAndGaps.join('; ') || 'None identified'}</p>
                    <p style={{ margin: 0, fontSize: 13 }}><strong>Rationale:</strong> {submittedSummary.decisionRationale}</p>
                  </section>
                ) : summaryError ? (
                  <section style={{ textAlign: 'left', backgroundColor: '#fff7ed', border: '1px solid #fed7aa', borderRadius: 12, padding: 16, marginBottom: 20 }}>
                    <p role="alert" style={{ margin: '0 0 10px', fontSize: 13, color: '#9a3412' }}>{summaryError}</p>
                    <button type="button" className="api-btn" onClick={handleRetrySummary} disabled={summaryRetrying}>
                      {summaryRetrying ? 'Retrying summary…' : 'Retry AI Summary'}
                    </button>
                  </section>
                ) : (
                  <p role="status" style={{ fontSize: 13, marginBottom: 20 }}>
                    Drafting the AI hiring summary…
                  </p>
                )}

                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  {isTech && (overallRecommendation === 'strong_hire' || overallRecommendation === 'hire') && (
                    <button
                      type="button"
                      className="api-btn"
                      onClick={() => setShowHrScheduler(true)}
                      style={{ width: '100%', padding: '12px 20px', borderRadius: 10, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8, fontSize: 14, fontWeight: 700 }}
                    >
                      <Calendar size={16} aria-hidden="true" /> Schedule HR Interview Now
                    </button>
                  )}

                  {!isTech && (overallRecommendation === 'strong_hire' || overallRecommendation === 'hire') && (
                    <button
                      type="button"
                      className="api-btn"
                      onClick={async () => {
                        try {
                          await fetch(`${apiUrl}/api/applications/${app?._id || id}/advance`, {
                            method: 'POST',
                            headers: { Authorization: `Bearer ${token}` }
                          });
                        } catch (_e) { /* proceed anyway */ }
                        navigate(`/recruiter/candidates?candidate=${app?._id || id}`);
                      }}
                      style={{ width: '100%', padding: '12px 20px', borderRadius: 10, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8, fontSize: 14, fontWeight: 700, backgroundColor: 'var(--success)' }}
                    >
                      <Mail size={16} aria-hidden="true" /> Issue Offer Letter
                    </button>
                  )}

                  <button
                    type="button"
                    className="interview-workspace__secondary-button"
                    onClick={() => navigate('/recruiter/candidates')}
                    style={{ width: '100%', padding: '12px 20px', borderRadius: 10, fontSize: 14 }}
                  >
                    Return to Candidates Pipeline
                  </button>
                </div>
              </div>
            )}

          </div>
        </div>
      </>
    );
  }

  return (
    <div className="conduct-workspace">
      {/* ── TOP HEADER ──────────────────────────────────────────────────────── */}
      <header className="conduct-header">
        <div className="conduct-header__inner">
          <div className="conduct-header__identity">
            <button
              type="button"
              onClick={() => navigate('/recruiter/candidates')}
              className="conduct-header__back"
            >
              <ArrowLeft size={18} aria-hidden="true" />
              <span>Back to Pipeline</span>
            </button>
            <div className="conduct-header__title">
              <div className="conduct-header__eyebrow">
                {isTech ? 'Technical Interview Round' : 'HR Culture Round'}
              </div>
              <h1>
                Conduct Evaluation — {candidate?.name || 'Candidate Profile'}
              </h1>
            </div>
          </div>

          <div className="conduct-header__status">
            <span className="conduct-header__scheduled">
              {interview.status?.toUpperCase() || 'SCHEDULED'}
            </span>
            <span className="conduct-header__progress" aria-label={`${completedSectionCount} of 5 sections complete`}>
              {completedSectionCount} of 5 sections complete
            </span>
          </div>
        </div>
      </header>

      {/* ── MAIN WORKSPACE CONTENT ─────────────────────────────────────────── */}
      <main className="conduct-page__main">

        <div className="conduct-layout">
          
          {/* ── LEFT COLUMN: CANDIDATE SUMMARY & INTEL ───────────────────── */}
          <aside className="conduct-sidebar">
            
            {/* Candidate Identity Card */}
            <section className="conduct-candidate-card">
              <div className="conduct-candidate__identity">
                <div className="conduct-candidate__avatar" aria-hidden="true">
                  {candidate?.name ? candidate.name.charAt(0).toUpperCase() : 'C'}
                </div>
                <div>
                  <h2 className="conduct-candidate__name">
                    {candidate?.name || 'Candidate Name'}
                  </h2>
                  <p className="conduct-candidate__email" title={candidate?.email}>
                    {candidate?.email}
                  </p>
                </div>
              </div>

              <dl className="conduct-candidate__details">
                <div><dt>Applied position</dt><dd>{job?.title || 'Engineer'}</dd></div>
                <div><dt>Location</dt><dd>{job?.location || 'Remote'}</dd></div>
                <div><dt>Experience</dt><dd>{app?.experience || 0} years</dd></div>
                {app?.currentCompany && (
                  <div><dt>Current company</dt><dd>{app.currentCompany}</dd></div>
                )}
              </dl>

              {/* PDF Resume Link Button */}
              {app?.resumeUrl && (
                <button
                  type="button"
                  onClick={() => setPreviewPdfUrl(app.resumeUrl || null)}
                  className="conduct-resume-button"
                >
                  <FileText size={16} aria-hidden="true" /> View Candidate PDF Resume
                </button>
              )}
              <section className="conduct-candidate__interview" aria-label="Interview details">
                <h3><Clock size={16} aria-hidden="true" /> Interview details</h3>
                <p><Calendar size={14} aria-hidden="true" /> {interview.scheduledAt ? new Date(interview.scheduledAt).toLocaleString() : 'Scheduled'}</p>
                <p><Award size={14} aria-hidden="true" /> <span className="conduct-candidate__round">{isTech ? 'Technical competency' : 'HR and culture alignment'}</span></p>
              </section>
              <section className="conduct-candidate__progress" aria-label="Evaluation progress">
                <h3>Evaluation progress</h3>
                <ul>
                  {progressSections.map((section) => (
                    <li key={section.label} className={section.complete ? 'is-complete' : ''}>
                      {section.complete
                        ? <CheckCircle2 size={16} aria-hidden="true" />
                        : <Circle size={16} aria-hidden="true" />}
                      <span>{section.label}</span>
                    </li>
                  ))}
                </ul>
              </section>
            </section>

          </aside>

          {/* ── RIGHT COLUMN: INTERACTIVE EVALUATION & SCORECARD FORM ────── */}
          <div className="conduct-form">
            <section className="conduct-card" aria-label="Interview guide and rubrics">
              <InterviewStepHeading
                number={1}
                title="Interview guide & rubrics"
                description="Review the tailored questions and rubric cues for this interview."
                badge={<span className="conduct-ai-badge"><Sparkles size={13} aria-hidden="true" /> AI guide</span>}
                trailing={
                  <button
                    type="button"
                    className="conduct-secondary-button"
                    onClick={handleGenerateGuide}
                    disabled={guideLoading}
                  >
                    <Sparkles size={15} aria-hidden="true" />
                    {guideLoading ? 'Generating guide…' : guide ? 'Regenerate guide' : 'Generate guide'}
                  </button>
                }
              />
              {guideError && <p role="alert" className="conduct-inline-error"><AlertCircle size={16} aria-hidden="true" />{guideError}</p>}
              {guide ? (
                <div className="conduct-guide">
                  {guide.focusAreas.length > 0 && (
                    <div className="conduct-guide__focus">
                      <h3>Focus areas</h3>
                      <div className="conduct-guide__chips">
                        {guide.focusAreas.map((area) => <span className="conduct-guide__chip" key={area}>{area}</span>)}
                      </div>
                    </div>
                  )}
                  {guide.questions.length > 0 ? (
                    <div className="conduct-guide__workspace">
                      <nav className="conduct-guide__navigator" aria-label="Interview questions">
                        {guide.questions.map((question, index) => (
                          <button
                            key={question.id}
                            type="button"
                            className={`conduct-guide__nav-item${index === activeGuideQuestionIndexSafe ? ' is-active' : ''}`}
                            aria-current={index === activeGuideQuestionIndexSafe ? 'step' : undefined}
                            aria-label={`Question ${index + 1}: ${question.competency}`}
                            onClick={() => setActiveGuideQuestionIndex(index)}
                          >
                            <span className="conduct-guide__nav-number">{String(index + 1).padStart(2, '0')}</span>
                            <span className="conduct-guide__nav-copy">
                              <strong>{question.competency}</strong>
                              <small>Question {index + 1}</small>
                            </span>
                          </button>
                        ))}
                      </nav>
                      <label className="conduct-guide__mobile-selector">
                        Select interview question
                        <select
                          value={activeGuideQuestionIndexSafe}
                          onChange={(event) => setActiveGuideQuestionIndex(Number(event.target.value))}
                        >
                          {guide.questions.map((question, index) => (
                            <option key={question.id} value={index}>
                              {index + 1}. {question.competency}
                            </option>
                          ))}
                        </select>
                      </label>
                      {activeGuideQuestion && (
                        <article className="conduct-question" aria-label={`Question ${activeGuideQuestionIndexSafe + 1}`}>
                          <div className="conduct-question__topline">
                            <span className="conduct-guide__chip">{activeGuideQuestion.competency}</span>
                            <span>Question {activeGuideQuestionIndexSafe + 1} of {guide.questions.length}</span>
                          </div>
                          <h3 aria-live="polite">{activeGuideQuestion.question}</h3>
                          <p className="conduct-question__reason">
                            <Info size={15} aria-hidden="true" />
                            <span><strong>Why this question</strong> {activeGuideQuestion.targetReason}</span>
                          </p>
                          <details className="conduct-question__rubric">
                            <summary className="conduct-question__rubric-toggle">
                              <span>Show 1 / 3 / 5 rubric cues</span>
                              <ChevronDown size={16} aria-hidden="true" />
                            </summary>
                            <div className="conduct-rubric-grid">
                              <div><h4>1 · Weak</h4><p>{activeGuideQuestion.rubricCues.weak_1}</p></div>
                              <div><h4>3 · Meets bar</h4><p>{activeGuideQuestion.rubricCues.meetsBar_3}</p></div>
                              <div><h4>5 · Exceptional</h4><p>{activeGuideQuestion.rubricCues.exceptional_5}</p></div>
                            </div>
                          </details>
                          {activeQuestionResponse && (
                            <div className="conduct-question__fields">
                              <label className="conduct-field">
                                Question rating (optional)
                                <select
                                  value={activeQuestionResponse.score}
                                  aria-label={`Question rating for question ${activeGuideQuestionIndexSafe + 1}`}
                                  onChange={(event) => setQuestionResponses((previous) => previous.map((item) => item.questionId === activeGuideQuestion.id ? { ...item, score: event.target.value ? Number(event.target.value) : '' } : item))}
                                >
                                  <option value="">Not rated</option>
                                  {[1, 2, 3, 4, 5].map((score) => <option key={score} value={score}>{score}</option>)}
                                </select>
                              </label>
                              <label className="conduct-field">
                                Answer evidence (optional)
                                <input
                                  value={activeQuestionResponse.answerNote}
                                  maxLength={400}
                                  onChange={(event) => setQuestionResponses((previous) => previous.map((item) => item.questionId === activeGuideQuestion.id ? { ...item, answerNote: event.target.value } : item))}
                                  placeholder="Add a brief note about the candidate's answer"
                                />
                              </label>
                            </div>
                          )}
                          <div className="conduct-guide__pager">
                            <button
                              type="button"
                              className="conduct-guide__pager-button"
                              disabled={activeGuideQuestionIndexSafe === 0}
                              onClick={() => setActiveGuideQuestionIndex(activeGuideQuestionIndexSafe - 1)}
                            >
                              <ArrowLeft size={15} aria-hidden="true" /> Previous
                            </button>
                            <span>Question {activeGuideQuestionIndexSafe + 1} of {guide.questions.length}</span>
                            <button
                              type="button"
                              className="conduct-guide__pager-button"
                              disabled={activeGuideQuestionIndexSafe === guide.questions.length - 1}
                              onClick={() => setActiveGuideQuestionIndex(activeGuideQuestionIndexSafe + 1)}
                            >
                              Next <ArrowRight size={15} aria-hidden="true" />
                            </button>
                          </div>
                        </article>
                      )}
                    </div>
                  ) : (
                    <div className="conduct-empty-state">
                      <Sparkles size={20} aria-hidden="true" />
                      <p>This guide does not contain any interview questions yet.</p>
                    </div>
                  )}
                </div>
              ) : (
                <div className="conduct-empty-state">
                  <Sparkles size={20} aria-hidden="true" />
                  <p>No interview guide yet. Generate one to see tailored questions and grading rubrics for this candidate.</p>
                </div>
              )}
            </section>

            <form onSubmit={handleSubmitScorecard} className="conduct-form__steps">
              {error && (
                <div role="alert" className="conduct-inline-error">
                  <AlertCircle size={16} aria-hidden="true" /> {error}
                </div>
              )}

              <section className="conduct-card" aria-label="Competency ratings">
                <InterviewStepHeading
                  number={2}
                  title="Competency ratings"
                  description="Rate each area from 1 = Weak to 5 = Exceptional."
                  trailing={<span className="conduct-average">Average <strong>{averageRating}</strong> / 5</span>}
                />
                <fieldset className="conduct-rating-list">
                  <legend className="sr-only">Competency ratings from one to five</legend>
                  {criteriaRatings.map((rating, index) => (
                    <div key={rating.criterion} className="conduct-rating-row">
                      <div className="conduct-rating-row__detail">
                        <div>
                          <h3>{rating.criterion}</h3>
                          <p>Rate evidence observed in this competency.</p>
                        </div>
                        <div className="conduct-rating-row__control">
                          <div role="radiogroup" aria-label={`Rate ${rating.criterion}`} className="conduct-rating__stars">
                            {[1, 2, 3, 4, 5].map((star) => (
                              <button
                                key={star}
                                type="button"
                                role="radio"
                                data-score={star}
                                aria-label={`${rating.criterion}: Rate ${star} out of 5`}
                                aria-checked={star === rating.score}
                                tabIndex={star === rating.score ? 0 : -1}
                                className="conduct-rating__star"
                                onClick={() => setCriteriaRatings((previous) => previous.map((item, itemIndex) => itemIndex === index ? { ...item, score: star } : item))}
                                onKeyDown={(event) => {
                                  const increment = event.key === 'ArrowRight' || event.key === 'ArrowUp';
                                  const decrement = event.key === 'ArrowLeft' || event.key === 'ArrowDown';
                                  if (!increment && !decrement) return;
                                  event.preventDefault();
                                  const nextScore = Math.min(5, Math.max(1, star + (increment ? 1 : -1)));
                                  event.currentTarget.parentElement
                                    ?.querySelector<HTMLButtonElement>(`[data-score="${nextScore}"]`)
                                    ?.focus();
                                  setCriteriaRatings((previous) => previous.map((item, itemIndex) => itemIndex === index ? { ...item, score: nextScore } : item));
                                }}
                              >
                                <Star size={20} aria-hidden="true" />
                              </button>
                            ))}
                          </div>
                          <span className="conduct-rating__value" aria-live="polite">
                            {rating.score} · {RATING_LABELS[rating.score - 1]}
                          </span>
                        </div>
                      </div>
                      <label className="conduct-field conduct-rating-row__evidence">
                        Evidence (optional)
                        <input
                          value={rating.evidenceNote}
                          maxLength={400}
                          onChange={(event) => setCriteriaRatings((previous) => previous.map((item, itemIndex) => itemIndex === index ? { ...item, evidenceNote: event.target.value } : item))}
                          placeholder="Add an example observed during the interview"
                          aria-label={`${rating.criterion} evidence note`}
                        />
                      </label>
                    </div>
                  ))}
                </fieldset>
              </section>

              <section className="conduct-card" aria-label="Overall recommendation">
                <InterviewStepHeading
                  number={3}
                  title="Overall recommendation"
                  description="Choose the recommendation that best reflects the evidence."
                />
                <fieldset className="conduct-recommendations">
                  <legend className="sr-only">Overall recommendation *</legend>
                  <div className="conduct-recommendations__grid">
                    {SCORECARD_RECOMMENDATIONS.map((option) => {
                      const isPositive = option.value === 'strong_hire' || option.value === 'hire';
                      return (
                        <label
                          key={option.value}
                          className={`conduct-recommendation conduct-recommendation--${isPositive ? 'positive' : 'negative'}`}
                        >
                          <input
                            type="radio"
                            name="overallRecommendation"
                            value={option.value}
                            checked={overallRecommendation === option.value}
                            onChange={() => setOverallRecommendation(option.value)}
                            required
                          />
                          <span className="conduct-recommendation__card">
                            <span>{option.label}</span>
                            <Check size={17} aria-hidden="true" />
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </fieldset>
              </section>

              <section className="conduct-card" aria-label="Overall feedback">
                <InterviewStepHeading
                  number={4}
                  title="Overall feedback"
                  description="Required — provide at least 10 characters of specific, role-related feedback."
                />
                <div className="conduct-feedback">
                  <label className="conduct-field" htmlFor="conduct-overall-notes">
                    Overall feedback notes <span className="conduct-required" aria-hidden="true">*</span>
                    <textarea
                      id="conduct-overall-notes"
                      rows={5}
                      value={overallNotes}
                      minLength={10}
                      onChange={(event) => setOverallNotes(event.target.value)}
                      placeholder="Summarize the evidence you heard, specific examples, and how they relate to the role."
                      required
                      aria-describedby="conduct-feedback-help conduct-feedback-count"
                    />
                  </label>
                  <div className="conduct-feedback__footer">
                    <span id="conduct-feedback-help">Share specific examples and role-related evidence.</span>
                    <span id="conduct-feedback-count" aria-live="polite">{overallNotes.length} characters</span>
                  </div>
                  <label className="conduct-field" htmlFor="conduct-concerns">
                    Concerns or gaps (optional)
                    <textarea
                      id="conduct-concerns"
                      rows={3}
                      value={concernsOrGaps}
                      maxLength={600}
                      onChange={(event) => setConcernsOrGaps(event.target.value)}
                      placeholder="Note any specific gaps, risks, or follow-up areas."
                    />
                  </label>
                </div>
              </section>

              <div className="conduct-action-bar">
                <button
                  type="button"
                  onClick={() => navigate('/recruiter/candidates')}
                  className="conduct-secondary-button"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="api-btn conduct-submit-button"
                >
                  <Send size={16} aria-hidden="true" />
                  <span>{submitting ? 'Submitting…' : 'Submit evaluation'}</span>
                </button>
              </div>
            </form>
          </div>

        </div>
      </main>

      {/* PDF VIEWER MODAL */}
      <PdfViewerModal
        isOpen={!!previewPdfUrl}
        onClose={() => setPreviewPdfUrl(null)}
        pdfUrl={previewPdfUrl || ''}
        candidateName={candidate?.name || 'Candidate'}
      />
    </div>
  );
};
