
import uuid
import psycopg

from langgraph.graph import StateGraph, START, END
from langgraph.checkpoint.postgres import PostgresSaver
from langgraph.checkpoint.memory import MemorySaver
from langgraph.types import interrupt, Command

from .config import DATABASE_URL
from .state import ChestXrayState

from .agents import (
    supervisor_agent,
    results_analysis_agent,
    medical_research_agent,
    hospital_discovery_agent,
    doctor_discovery_agent,
    report_generation_agent,
    safety_validation_agent,
    human_approval_agent,
)


EXECUTION_ORDER = [
    "results_analysis_agent",
    "medical_research_agent",
    "hospital_discovery_agent",
    "doctor_discovery_agent",
]



_db_connection = None


def route_agents(state: ChestXrayState):
    selected_agents = state.get("selected_agents", [])

    for agent in EXECUTION_ORDER:
        if agent in selected_agents:
            return agent

    if state.get("workflow_type") == "discovery_only":
        return END

    return "report_generation_agent"


def route_next_agent(state: ChestXrayState, current_agent: str):
    selected_agents = state.get("selected_agents", [])
    current_index = EXECUTION_ORDER.index(current_agent)

    for agent in EXECUTION_ORDER[current_index + 1:]:
        if agent in selected_agents:
            return agent

    if state.get("workflow_type") == "discovery_only":
        return END

    return "report_generation_agent"


def route_after_report_generation(state: ChestXrayState):
    status = str(
        state.get("report_generation_status", "")
    ).lower()

    report = str(state.get("report_draft", "")).strip()
    error = state.get("report_generation_error", "")

    if status in ["failed", "error"]:
        return END

    if error or not report:
        return END

    if report.lower().startswith("report generation failed"):
        return END

    return "safety_validation_agent"


def route_after_safety_validation(state: ChestXrayState):
    status = str(
        state.get("safety_validation_status", "")
    ).lower()

    if status in ["approved", "passed"]:
        return "human_approval_agent"

    return END


def route_after_human_approval(state: ChestXrayState):
    if state.get("report_approved"):
        return END

    if state.get("human_feedback", "").strip():
        return "report_generation_agent"

    return END


def build_workflow():

    workflow = StateGraph(ChestXrayState)

    
    workflow.add_node("supervisor_agent", supervisor_agent)
    workflow.add_node("results_analysis_agent", results_analysis_agent)
    workflow.add_node("medical_research_agent", medical_research_agent)
    workflow.add_node("hospital_discovery_agent", hospital_discovery_agent)
    workflow.add_node("doctor_discovery_agent", doctor_discovery_agent)
    workflow.add_node("report_generation_agent", report_generation_agent)
    workflow.add_node("safety_validation_agent", safety_validation_agent)
    workflow.add_node("human_approval_agent", human_approval_agent)

    workflow.add_edge(START, "supervisor_agent")

    route_map = {
        "results_analysis_agent": "results_analysis_agent",
        "medical_research_agent": "medical_research_agent",
        "hospital_discovery_agent": "hospital_discovery_agent",
        "doctor_discovery_agent": "doctor_discovery_agent",
        "report_generation_agent": "report_generation_agent",
        END: END,
    }

    workflow.add_conditional_edges(
        "supervisor_agent",
        route_agents,
        route_map,
    )

    for agent_name in EXECUTION_ORDER:
        workflow.add_conditional_edges(
            agent_name,
            lambda state, current=agent_name:
                route_next_agent(state, current),
            route_map,
        )

    workflow.add_conditional_edges(
        "report_generation_agent",
        route_after_report_generation,
        {
            "safety_validation_agent": "safety_validation_agent",
            END: END,
        },
    )

    workflow.add_conditional_edges(
        "safety_validation_agent",
        route_after_safety_validation,
        {
            "human_approval_agent": "human_approval_agent",
            END: END,
        },
    )

    workflow.add_conditional_edges(
        "human_approval_agent",
        route_after_human_approval,
        {
            "report_generation_agent": "report_generation_agent",
            END: END,
        },
    )

    return workflow




def compile_medical_workflow():

    global _db_connection

    graph = build_workflow()

    if DATABASE_URL:

        _db_connection = psycopg.connect(
            DATABASE_URL,
            autocommit=True,
            prepare_threshold=0,
        )

        checkpointer = PostgresSaver(_db_connection)
        checkpointer.setup()

        print("PostgreSQL checkpointing enabled.")

        return graph.compile(checkpointer=checkpointer)

    print("WARNING: PostgreSQL unavailable in configuration.")
    print("Using MemorySaver instead.")

    return graph.compile(checkpointer=MemorySaver())


medical_workflow = compile_medical_workflow()




def _agent_display_fields(result: dict) -> dict:

    return {
        "supervisor_reasoning": result.get("supervisor_reasoning", ""),
        "selected_agents": result.get("selected_agents", []),
        "missing_information": result.get("missing_information", []),
        "analysis_results": result.get("analysis_results", ""),
        "research_results": result.get("research_results", ""),
        "research_sources": result.get("research_sources", []),
        "hospital_results": result.get("hospital_results", ""),
        "doctor_results": result.get("doctor_results", ""),
        "report_draft": result.get("report_draft", ""),
        "final_report": result.get("final_report", ""),
        "safety_review": result.get("safety_review", ""),
        "safety_warnings": result.get("safety_warnings", []),
        "safety_validation_status": result.get(
            "safety_validation_status", ""
        ),
        "report_approved": result.get("report_approved", False),
        "workflow_status": result.get("workflow_status", ""),
        "messages": result.get("messages", []),
    }


def _format_result(result: dict, thread_id: str) -> dict:

    fields = _agent_display_fields(result)

    return {
        **fields,
        "thread_id": thread_id,
        "report": (
            result.get("final_report")
            or result.get("report_draft")
            or ""
        ),
        "report_generation_status": result.get(
            "report_generation_status", ""
        ),
        "report_generation_error": result.get(
            "report_generation_error", ""
        ),
        "__interrupt__": result.get("__interrupt__", []),
    }




def run_medical_workflow(
    user_query: str,
    cnn_predictions: list,
    top_finding: str = "",
    patient_location: str = "",
    requested_specialty: str = "",
    thread_id: str = "",
):

    if not thread_id:
        thread_id = str(uuid.uuid4())

    config = {
        "configurable": {
            "thread_id": thread_id
        }
    }

    initial_state: ChestXrayState = {
        "user_query": user_query,
        "cnn_predictions": cnn_predictions,
        "top_finding": top_finding,
        "patient_location": patient_location,
        "requested_specialty": requested_specialty,
        "workflow_type": "",
        "hospital_results": "",
        "doctor_results": "",
        "selected_agents": [],
        "supervisor_reasoning": "",
        "missing_information": [],
        "analysis_results": "",
        "research_results": "",
        "research_sources": [],
        "report_draft": "",
        "final_report": "",
        "report_generation_status": "pending",
        "report_generation_error": "",
        "safety_review": "",
        "safety_warnings": [],
        "safety_validation_status": "pending",
        "report_approved": False,
        "human_feedback": "",
        "messages": [],
        "llm_calls": 0,
        "workflow_status": "running",
    }

    print("\n========== MEDICAL WORKFLOW INPUT ==========")
    print("Thread ID:", thread_id)
    print("Prediction count:", len(cnn_predictions or []))

    result = medical_workflow.invoke(
        initial_state,
        config=config,
    )

    print("\n========== MEDICAL WORKFLOW COMPLETED/PAUSED ==========")
    print("Thread ID:", thread_id)
    print("Workflow status:", result.get("workflow_status"))

    return _format_result(result, thread_id)




def resume_medical_workflow(
    thread_id: str,
    approved: bool,
    feedback: str = "",
):

    config = {
        "configurable": {
            "thread_id": thread_id
        }
    }

    result = medical_workflow.invoke(
        Command(
            resume={
                "approved": approved,
                "feedback": feedback,
            }
        ),
        config=config,
    )

    print("\n========== RESUMED MEDICAL WORKFLOW ==========")
    print("Thread ID:", thread_id)
    print("Patient approved:", approved)

    return _format_result(result, thread_id)
