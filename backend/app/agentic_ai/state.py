
from typing import TypedDict, Annotated, Any
import operator

from langchain_core.messages import AnyMessage


class ChestXrayState(TypedDict, total=False):

    # Conversation messages
    messages: Annotated[list[AnyMessage], operator.add]

    # User request
    user_id: str
    user_query: str
    patient_location: str
    requested_specialty: str

    # Workflow type
    workflow_type: str

    # Discovery results
    hospital_results: str
    doctor_results: str

    # CNN results
    cnn_predictions: list[dict[str, Any]]
    top_finding: str

    # Agent coordination
    selected_agents: list[str]
    supervisor_reasoning: str
    missing_information: list[str]

    # Analysis
    analysis_results: str
    pathology_details: dict[str, Any]

    # Medical research
    research_results: str
    research_sources: list[dict[str, Any]]

    # Report generation
    report_draft: str
    final_report: str
    report_generation_status: str
    report_generation_error: str

    # Safety validation
    safety_review: str
    safety_warnings: list[str]
    safety_validation_status: str
    report_approved: bool

    # Human feedback
    human_feedback: str
    clinician_verified_labels: dict[str, Any]

    # Workflow tracking
    current_step: str
    workflow_status: str
    llm_calls: int

    thread_id: str