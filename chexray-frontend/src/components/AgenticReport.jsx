
import { useEffect, useState } from 'react';
import {
    generateAgenticReport,
    approveAgenticReport,
} from '../api';
import FormattedAIContent from './FormattedAIContent';
import './AgenticReport.css';

const DEFAULT_QUERY =
    'Explain the selected chest X-ray finding, discuss its possible causes and clinical significance, and review all CNN predictions with relevant medical research.';

export default function AgenticReport({ predictions = [], topFinding = '' }) {
    const [userQuery, setUserQuery] = useState(DEFAULT_QUERY);
    const [selectedFinding, setSelectedFinding] = useState(topFinding);

    const [loadingMode, setLoadingMode] = useState('');
    const [error, setError] = useState('');
    const [draftData, setDraftData] = useState(null);
    const [finalData, setFinalData] = useState(null);
    const [approvalChecked, setApprovalChecked] = useState(false);
    const [threadId, setThreadId] = useState('');
    const [revisionFeedback, setRevisionFeedback] = useState('');

    useEffect(() => {
        setSelectedFinding(topFinding || predictions[0]?.pathology || '');
    }, [topFinding, predictions]);

    const hasPredictions =
        Array.isArray(predictions) && predictions.length > 0;

    const isLoading = Boolean(loadingMode);

    const canGenerate =
        hasPredictions &&
        Boolean(selectedFinding) &&
        Boolean(userQuery.trim()) &&
        !isLoading;

    const predictionDetails = predictions
        .map(
            (item, index) =>
                `${index + 1}. ${item.pathology}: ${formatScore(item.probability)}`
        )
        .join('\n');

    async function handleGenerateDraft(event) {
        event.preventDefault();

        if (!hasPredictions) {
            setError('CNN predictions are unavailable. Please upload an X-ray first.');
            return;
        }

        if (!selectedFinding) {
            setError('Please select a finding for the report.');
            return;
        }

        if (!userQuery.trim()) {
            setError('Please enter the report instructions.');
            return;
        }

        const strongestFinding =
            topFinding || predictions[0]?.pathology || selectedFinding;

        setLoadingMode('draft');
        setError('');
        setDraftData(null);
        setFinalData(null);
        setThreadId('');
        setRevisionFeedback('');
        sessionStorage.removeItem('finalReport');
        setApprovalChecked(false);

        try {
            const result = await generateAgenticReport({
                user_query: `
Create a preliminary AI-assisted chest X-ray medical report for patient review.
Include complete, untruncated sections for every requested topic and all agent findings.

STRONGEST CNN FINDING:
${strongestFinding}

PATIENT-SELECTED FINDING TO EXPLAIN IN DETAIL:
${selectedFinding}

ALL ORIGINAL CNN PREDICTIONS:
${predictionDetails}

USER'S REPORT REQUEST:
${userQuery.trim()}

REPORT REQUIREMENTS:
1. Explain the patient-selected finding in understandable medical language.
2. Discuss possible causes, mechanisms, clinical associations and differential explanations as general medical possibilities.
3. Explain the significance of the other predicted findings.
4. Include every original CNN prediction and its exact supplied score.
5. Incorporate relevant medical research returned by the research agent.
6. Explain limitations and uncertainty.
7. Do not invent patient history, examination findings, test results, causes or references.
8. Do not present model scores as calibrated probabilities or confirmed diagnoses.
9. Always put a blank line before and after every heading and every Markdown table.

Prepare a preliminary report for patient review, not a clinical diagnosis.
                `.trim(),

                predictions,
                top_finding: strongestFinding,
                selected_finding: selectedFinding,
                patient_location: '',
                requested_specialty: '',
            });

            if (!result?.thread_id) {
                throw new Error(
                    'The backend did not return a workflow thread ID.'
                );
            }

            setThreadId(result.thread_id);

            const preliminaryReport =
                result?.report_draft || result?.report;

            if (!preliminaryReport) {
                throw new Error(
                    'The backend did not return a preliminary medical report. Please try again.'
                );
            }

            setDraftData({
                ...result,
                report: preliminaryReport,
                report_draft: preliminaryReport,
            });
        } catch (err) {
            setError(err.message || 'Failed to generate the preliminary report.');
        } finally {
            setLoadingMode('');
        }
    }

    async function handleApproveAndGenerate() {
        if (!approvalChecked) {
            setError('Please confirm that you have reviewed the preliminary report.');
            return;
        }

        if (!threadId) {
            setError('Workflow thread ID is missing. Please generate the report again.');
            return;
        }

        setLoadingMode('final');
        setError('');

        try {
            const result = await approveAgenticReport({
                thread_id: threadId,
                approved: true,
                feedback: '',
            });

            if (result?.report_approved !== true || !result?.final_report) {
                throw new Error(
                    'The backend did not confirm approval or return the final report.'
                );
            }

            const finalReportText = result.final_report;

            setFinalData({
                ...result,
                report: finalReportText,
            });

            sessionStorage.setItem(
                'finalReport',
                JSON.stringify({
                    report: finalReportText,
                    predictions,
                    finding: selectedFinding,
                    createdAt: new Date().toLocaleString(),
                })
            );
        } catch (err) {
            setError(err.message || 'Failed to approve the report.');
        } finally {
            setLoadingMode('');
        }
    }

    async function handleRequestRevision() {
        if (!threadId) {
            setError('Workflow thread ID is missing. Please generate the report again.');
            return;
        }

        if (!revisionFeedback.trim()) {
            setError('Please explain what changes you want in the report.');
            return;
        }

        setLoadingMode('revision');
        setError('');

        try {
            const result = await approveAgenticReport({
                thread_id: threadId,
                approved: false,
                feedback: revisionFeedback.trim(),
            });

            const revisedReport =
                result?.report_draft || result?.report;

            if (!revisedReport) {
                throw new Error(
                    'The backend did not return a revised preliminary report.'
                );
            }

            setDraftData((previous) => ({
                ...previous,
                ...result,
                report: revisedReport,
                report_draft: revisedReport,
            }));

            setRevisionFeedback('');
            setApprovalChecked(false);
            setFinalData(null);

            sessionStorage.removeItem('finalReport');
        } catch (err) {
            setError(err.message || 'Failed to revise the preliminary report.');
        } finally {
            setLoadingMode('');
        }
    }

    function startNewReport() {
        setDraftData(null);
        setFinalData(null);
        setThreadId('');
        setRevisionFeedback('');
        sessionStorage.removeItem('finalReport');
        setApprovalChecked(false);
        setError('');
    }

    return (
        <section className="agentic-report">

            <div className="agentic-report__header">
                <div>
                    <span className="agentic-report__eyebrow mono">
                        MULTI-AGENT MEDICAL REVIEW
                    </span>

                    <h2 className="agentic-report__title">
                        AI Medical Report
                    </h2>

                    <p className="agentic-report__description">
                        Select a finding, generate your medical report, review it,
                        and approve the final appointment-ready version.
                    </p>
                </div>

                <span className="agentic-report__status mono">
                    {loadingMode === 'draft'
                        ? 'GENERATING DRAFT'
                        : loadingMode === 'final'
                            ? 'FINALIZING'
                            : loadingMode === 'revision'
                                ? 'REVISING REPORT'
                                : finalData
                                    ? 'FINAL REPORT READY'
                                    : draftData
                                        ? 'AWAITING APPROVAL'
                                        : 'READY'}
                </span>
            </div>

            <div className="agentic-report__finding">
                <span className="agentic-report__finding-label mono">
                    STRONGEST CNN FINDING
                </span>

                <strong>{topFinding || predictions[0]?.pathology || 'Not available'}</strong>

                <span className="agentic-report__finding-count">
                    {predictions.length} prediction results supplied to the agents
                </span>
            </div>

            {hasPredictions && (
                <PredictionSummary predictions={predictions} />
            )}

            {!draftData && !finalData && (
                <form
                    className="agentic-report__form"
                    onSubmit={handleGenerateDraft}
                >
                    <div className="agentic-report__field">
                        <label htmlFor="report-selected-finding">
                            Select the finding to explain in detail
                        </label>

                        <select
                            id="report-selected-finding"
                            value={selectedFinding}
                            onChange={(event) => setSelectedFinding(event.target.value)}
                            disabled={isLoading}
                            required
                        >
                            {predictions.map((item) => (
                                <option key={item.pathology} value={item.pathology}>
                                    {item.pathology}
                                </option>
                            ))}
                        </select>

                        <p className="agentic-report__privacy-note">
                            The selected finding will receive detailed analysis.
                            All other prediction results will also be included.
                        </p>
                    </div>

                    <div className="agentic-report__field">
                        <label htmlFor="agentic-query">
                            Report instructions
                        </label>

                        <textarea
                            id="agentic-query"
                            value={userQuery}
                            onChange={(event) => setUserQuery(event.target.value)}
                            rows={4}
                            required
                            disabled={isLoading}
                        />
                    </div>

                    <p className="agentic-report__privacy-note">
                        Do not enter patient names, contact details or other personally
                        identifying information.
                    </p>

                    <button
                        className="agentic-report__button"
                        type="submit"
                        disabled={!canGenerate}
                    >
                        {loadingMode === 'draft'
                            ? 'Generating Preliminary Report...'
                            : 'Generate Preliminary Report →'}
                    </button>
                </form>
            )}

            {error && (
                <div className="agentic-report__error" role="alert">
                    {error}
                </div>
            )}

            {isLoading && (
                <div className="agentic-report__loading" aria-live="polite">
                    <div className="agentic-report__loading-indicator" />

                    <div>
                        <strong>
                            {loadingMode === 'final'
                                ? 'Finalizing your approved report'
                                : loadingMode === 'revision'
                                    ? 'Revising your preliminary report'
                                    : 'AI agents are preparing your report'}
                        </strong>

                        <p>
                            {loadingMode === 'final'
                                ? 'The existing workflow is being resumed after your approval.'
                                : loadingMode === 'revision'
                                    ? 'Your feedback is being applied to the existing report.'
                                    : 'The agents are analyzing the predictions and available medical research.'}
                        </p>
                    </div>
                </div>
            )}

            {draftData && !finalData && (
                <div className="agentic-report__results">

                    <div className="agentic-report__results-heading">
                        <span className="agentic-report__eyebrow mono">
                            PRELIMINARY OUTPUT
                        </span>

                        <h3>Review Your Medical Report</h3>

                        <p>
                            Selected finding: <strong>{selectedFinding}</strong>.
                            Review the report and all prediction scores before approval.
                        </p>
                    </div>

                    <div className="agentic-report__agent-grid">
                        <ReportSection
                            title="Supervisor Agent"
                            tag="AGENT 1 · ORCHESTRATION"
                            value={formatSupervisorOutput(draftData)}
                            emptyMessage="The backend did not return the supervisor output."
                            className="agentic-report__section--agent"
                        />

                        <ReportSection
                            title="Results Analysis Agent"
                            tag="AGENT 2 · CNN ANALYSIS"
                            value={draftData.analysis_results}
                            emptyMessage="The results analysis agent did not return an output."
                            className="agentic-report__section--agent"
                        />

                        <ReportSection
                            title="Medical Research Agent"
                            tag="AGENT 3 · PUBMED RESEARCH"
                            value={draftData.research_results}
                            emptyMessage="The medical research agent did not return an output."
                            className="agentic-report__section--agent"
                        />

                        <ReportSection
                            title="Hospital Discovery Agent"
                            tag="AGENT 4 · HOSPITALS"
                            value={draftData.hospital_results}
                            emptyMessage="No hospital output was returned. The agent may not have run or a patient location may not have been provided."
                            className="agentic-report__section--agent"
                        />

                        <ReportSection
                            title="Doctor Discovery Agent"
                            tag="AGENT 5 · SPECIALISTS"
                            value={draftData.doctor_results}
                            emptyMessage="No doctor output was returned. The agent may not have run or a patient location may not have been provided."
                            className="agentic-report__section--agent"
                        />

                        <ReportSection
                            title="Report Generation Agent"
                            tag="AGENT 6 · PRELIMINARY REPORT"
                            value={draftData.report_draft ?? draftData.report}
                            emptyMessage="The report generation agent did not return a draft."
                            className="agentic-report__section--agent agentic-report__section--main"
                        />

                        <ReportSection
                            title="Safety Validation Agent"
                            tag="AGENT 7 · SAFETY REVIEW"
                            value={formatSafetyOutput(draftData)}
                            emptyMessage="The safety validation agent did not return a review."
                            className="agentic-report__section--agent"
                            variant="warning"
                        />
                    </div>

                    <div className="agentic-report__approval">
                        <span className="agentic-report__eyebrow mono">
                            PATIENT REVIEW AND APPROVAL
                        </span>

                        <h3>Review Your Preliminary Report</h3>

                        <p>
                            You can approve this report for clinician review or
                            request changes before approving it.
                        </p>

                        <div className="agentic-report__field">
                            <label htmlFor="revision-feedback">
                                Request changes (optional)
                            </label>

                            <textarea
                                id="revision-feedback"
                                value={revisionFeedback}
                                onChange={(event) => {
                                    setRevisionFeedback(event.target.value);
                                    setError('');
                                }}
                                rows={4}
                                placeholder="Example: Explain the selected finding in more detail."
                                disabled={isLoading}
                            />
                        </div>

                        <button
                            type="button"
                            className="agentic-report__ghost"
                            onClick={handleRequestRevision}
                            disabled={isLoading || !revisionFeedback.trim()}
                        >
                            {loadingMode === 'revision'
                                ? 'Revising Report...'
                                : 'Request Changes'}
                        </button>

                        <label className="agentic-report__approval-check">
                            <input
                                type="checkbox"
                                checked={approvalChecked}
                                onChange={(event) => {
                                    setApprovalChecked(event.target.checked);
                                    setError('');
                                }}
                                disabled={isLoading}
                            />

                            <span>
                                I have reviewed the preliminary report and understand that
                                AI predictions are not confirmed diagnoses. I approve
                                this report for clinician review.
                            </span>
                        </label>

                        <button
                            className="agentic-report__button"
                            type="button"
                            onClick={handleApproveAndGenerate}
                            disabled={!approvalChecked || isLoading}
                        >
                            {loadingMode === 'final'
                                ? 'Approving Report...'
                                : 'Approve & Generate Final Report →'}
                        </button>
                    </div>
                </div>
            )}

            {finalData && (
                <div className="agentic-report__results">

                    <div className="agentic-report__final-heading">
                        <span className="agentic-report__eyebrow mono">
                            FINAL REPORT
                        </span>

                        <h3>Appointment-Ready Medical Report</h3>

                        <p>
                            Selected finding: <strong>{selectedFinding}</strong>.
                            Generated after patient approval for review by a qualified clinician.
                        </p>
                    </div>

                    <ReportSection
                        title="Complete Medical Report"
                        tag="FINAL CLINICAL SYNTHESIS"
                        value={finalData.report}
                        emptyMessage="The final medical report was not returned."
                        className="agentic-report__section--main"
                    />

                    <PredictionSummary predictions={predictions} />

                    <ReportSection
                        title="Supporting Medical Research"
                        tag="RESEARCH AGENT"
                        value={finalData.research_results}
                        emptyMessage="No supporting research was returned."
                        className="agentic-report__section--research"
                    />

                    <ReportSection
                        title="Safety Review"
                        tag="SAFETY AGENT"
                        value={finalData.safety_review}
                        emptyMessage="No safety review was returned."
                        className="agentic-report__section--safety"
                    />

                    <ReportSection
                        title="Safety Warnings"
                        tag="ALERTS & CAVEATS"
                        value={finalData.safety_warnings}
                        emptyMessage="No warnings were returned. This does not guarantee that the report is error-free."
                        className="agentic-report__section--warnings"
                        variant="warning"
                    />

                    <div className="agentic-report__final-actions">
                        <button
                            type="button"
                            className="agentic-report__ghost"
                            onClick={startNewReport}
                        >
                            Generate Another Report
                        </button>
                    </div>
                </div>
            )}

            <div className="agentic-report__disclaimer">
                <strong>Medical disclaimer:</strong> This report is AI-generated
                and intended to support discussion with a qualified clinician.
                CNN prediction scores and AI explanations are not confirmed
                diagnoses or calibrated clinical probabilities. The actual cause
                of a finding cannot be established from model scores alone.
            </div>

        </section>
    );
}


function formatAsText(value) {
    if (value === null || value === undefined || value === '') {
        return '';
    }

    if (Array.isArray(value)) {
        return value
            .map((item) => {
                if (typeof item === 'string') return item;
                return JSON.stringify(item, null, 2);
            })
            .join('\n');
    }

    if (typeof value === 'object') {
        return JSON.stringify(value, null, 2);
    }

    return String(value);
}

function formatSupervisorOutput(data) {
    const sections = [];

    if (data.supervisor_reasoning) {
        sections.push(`Supervisor reasoning:\n${formatAsText(data.supervisor_reasoning)}`);
    }

    if (data.selected_agents) {
        sections.push(`Selected agents:\n${formatAsText(data.selected_agents)}`);
    }

    if (data.missing_information) {
        sections.push(`Missing information:\n${formatAsText(data.missing_information)}`);
    }

    return sections.join('\n\n');
}

function formatSafetyOutput(data) {
    const sections = [];

    if (data.safety_review) {
        sections.push(`Safety review:\n${formatAsText(data.safety_review)}`);
    }

    if (data.safety_warnings) {
        sections.push(`Warnings:\n${formatAsText(data.safety_warnings)}`);
    }

    return sections.join('\n\n');
}


function PredictionSummary({ predictions }) {
    if (!Array.isArray(predictions) || predictions.length === 0) {
        return null;
    }

    return (
        <section className="agentic-report__predictions">
            <div className="agentic-report__predictions-heading">
                <h3>All CNN Prediction Results</h3>

                <span className="agentic-report__prediction-count mono">
                    {predictions.length} FINDINGS
                </span>
            </div>

            <div className="agentic-report__prediction-grid">
                {predictions.map((item, index) => (
                    <div
                        className={`agentic-report__prediction-card ${index === 0
                            ? 'agentic-report__prediction-card--top'
                            : ''
                            }`}
                        key={`${item.pathology}-${index}`}
                    >
                        <span className="agentic-report__prediction-name">
                            {item.pathology}
                        </span>

                        <strong className="agentic-report__prediction-score">
                            {formatScore(item.probability)}
                        </strong>
                    </div>
                ))}
            </div>

            <p className="agentic-report__prediction-note">
                These are model output scores, not confirmed diagnoses or calibrated
                probabilities of disease.
            </p>
        </section>
    );
}


function formatScore(value) {
    if (value === null || value === undefined || value === '') {
        return 'Not available';
    }

    const numeric = Number(value);

    if (!Number.isFinite(numeric)) {
        return String(value);
    }

    const percentage =
        numeric >= 0 && numeric <= 1
            ? numeric * 100
            : numeric;

    return `${percentage.toFixed(1)}%`;
}


function ReportSection({
    title,
    tag,
    value,
    emptyMessage,
    className = '',
    variant = 'default',
}) {
    return (
        <section className={`agentic-report__section ${className}`}>
            <header className="agentic-report__section-head">
                <h4>{title}</h4>
                {tag && <span className="agentic-report__section-tag mono">{tag}</span>}
            </header>

            <div className="agentic-report__section-content">
                <FormattedAIContent
                    value={value}
                    emptyMessage={emptyMessage}
                    variant={variant}
                />
            </div>
        </section>
    );
}
