import asyncio
import json
import re
import time

from langchain_core.messages import (
    AIMessage,
    HumanMessage,
    SystemMessage,
)

from .config import get_llm
from .mcp_tools import (
    search_pubmed,
    find_nearby_hospitals,
    find_nearby_doctors,
)
from .state import ChestXrayState


llm = get_llm()


def llm_text(system: str, prompt: str, max_tokens: int = 600) -> str:
    response = llm.bind(
        max_tokens=max_tokens
    ).invoke([
        SystemMessage(content=system),
        HumanMessage(content=prompt),
    ])

    content = response.content

    if isinstance(content, str):
        return content

    return str(content)


def _json_from_llm(text: str) -> dict:
    text = re.sub(
        r"```(?:json)?",
        "",
        text,
        flags=re.IGNORECASE,
    ).replace("```", "").strip()

    start = text.find("{")
    end = text.rfind("}") + 1

    if start == -1 or end <= start:
        raise ValueError("Agent did not return valid JSON.")

    return json.loads(text[start:end])


def _error_message(error: Exception) -> str:
    message = str(error).strip()

    if not message:
        message = error.__class__.__name__

    return message


AVAILABLE_AGENTS = [
    "results_analysis_agent",
    "medical_research_agent",
    "hospital_discovery_agent",
    "doctor_discovery_agent",
    "report_generation_agent",
    "safety_validation_agent",
]

REQUIRED_REPORT_AGENTS = [
    "results_analysis_agent",
    "medical_research_agent",
    "report_generation_agent",
    "safety_validation_agent",
]

REQUIRED_REPORT_SECTIONS = [
    "REPORT OVERVIEW",
    "CNN PREDICTION SUMMARY",
    "FINDINGS ANALYSIS",
    "RELEVANT MEDICAL RESEARCH",
    "MODEL LIMITATIONS",
    "IMPORTANT SAFETY NOTE",
]




def supervisor_agent(state: ChestXrayState):
    query = state.get("user_query", "")
    query_lower = query.lower()

    is_final_report = "patient approval:" in query_lower

    hospital_keywords = [
        "hospital",
        "hospitals",
        "medical college",
        "healthcare center",
    ]

    doctor_keywords = [
        "doctor",
        "doctors",
        "specialist",
        "specialists",
        "physician",
        "physicians",
        "clinic",
        "clinics",
    ]

    report_keywords = [
        "x-ray report",
        "xray report",
        "chest x-ray",
        "chest xray",
        "x-ray analysis",
        "xray analysis",
        "cnn prediction",
        "cnn predictions",
        "prediction results",
        "findings analysis",
        "medical report",
        "generate report",
        "full report",
        "analyze my scan",
        "analyse my scan",
    ]

    wants_hospitals = any(keyword in query_lower for keyword in hospital_keywords)
    wants_doctors = any(keyword in query_lower for keyword in doctor_keywords)
    wants_report = any(keyword in query_lower for keyword in report_keywords)

    if (wants_hospitals or wants_doctors) and not wants_report:
        selected = []

        if wants_hospitals and state.get("patient_location", "").strip():
            selected.append("hospital_discovery_agent")

        if wants_doctors and state.get("patient_location", "").strip():
            selected.append("doctor_discovery_agent")

        missing_information = []

        if not state.get("patient_location", "").strip():
            missing_information.append(
                "Patient location is required for nearby discovery."
            )

        if wants_doctors and not state.get("requested_specialty", "").strip():
            missing_information.append(
                "A requested specialty was not provided. "
                "General doctor discovery will be attempted."
            )

        print("\nSUPERVISOR OUTPUT")
        print("Workflow type: discovery_only")
        print("Selected agents:", selected)

        return {
            "workflow_type": "discovery_only",
            "selected_agents": selected,
            "supervisor_reasoning": (
                "This is a hospital/doctor discovery request. "
                "Only the requested discovery agents will run."
            ),
            "missing_information": missing_information,
            "messages": [
                AIMessage(
                    content="Supervisor selected discovery-only workflow."
                )
            ],
            "llm_calls": state.get("llm_calls", 0),
        }

    prompt = f"""
You are the supervisor of an AI-assisted Chest X-ray
Research and Reporting System.

Understand the user's request and select the appropriate
specialist agents.

AVAILABLE AGENTS:

1. results_analysis_agent:
   Organizes and interprets the existing CNN predictions.

2. medical_research_agent:
   Searches PubMed for relevant medical research.

3. hospital_discovery_agent:
   Finds nearby hospitals based on the patient's location.

4. doctor_discovery_agent:
   Finds nearby doctors and clinics based on location
   and requested specialty.

5. report_generation_agent:
   Creates a structured AI-assisted report using CNN
   predictions, results analysis and medical research.

6. safety_validation_agent:
   Checks the generated report for unsupported claims
   and unsafe medical statements.

INSTRUCTIONS:

- Always select all four required agents for a complete X-ray report.
- Never omit results_analysis_agent.
- Always include report_generation_agent and safety_validation_agent.
- Hospital and doctor discovery are optional.
- Select hospital discovery only when explicitly requested
  and a usable location is provided.
- Select doctor discovery only when explicitly requested
  and a usable location is provided.
- Never invent CNN predictions or medical research.
- Return valid JSON only.

USER REQUEST:
{query}

Return this JSON structure:

{{
    "selected_agents": [],
    "reasoning": "",
    "missing_information": []
}}
"""

    try:
        raw = llm_text(
            "You are a precise medical AI workflow supervisor. "
            "Output ONLY valid JSON starting with { and ending with }. No extra text.",
            prompt,
            max_tokens=500,
        )
        parsed = _json_from_llm(raw)
    except Exception as e:
        print("Supervisor error:", e)
        parsed = {
            "selected_agents": [
                "results_analysis_agent",
                "medical_research_agent",
            ],
            "reasoning": (
                "Fallback selection because supervisor parsing failed."
            ),
            "missing_information": [],
        }

    raw_selected = parsed.get("selected_agents", [])

    if not isinstance(raw_selected, list):
        raw_selected = []

    selected = [
        agent
        for agent in raw_selected
        if isinstance(agent, str) and agent in AVAILABLE_AGENTS
    ]

    selected = list(dict.fromkeys(REQUIRED_REPORT_AGENTS + selected))

    if not state.get("patient_location", "").strip():
        selected = [
            agent
            for agent in selected
            if agent not in ["hospital_discovery_agent", "doctor_discovery_agent"]
        ]

    if is_final_report:
        selected = [
            agent
            for agent in selected
            if agent not in ["hospital_discovery_agent", "doctor_discovery_agent"]
        ]

    print("\nSUPERVISOR OUTPUT")
    print(json.dumps(parsed, indent=2, ensure_ascii=False))
    print("Workflow type: xray_report")
    print("Final selected agents:", selected)

    return {
        "workflow_type": "xray_report",
        "selected_agents": selected,
        "supervisor_reasoning": parsed.get("reasoning", ""),
        "missing_information": parsed.get("missing_information", []),
        "messages": [
            AIMessage(content="Supervisor created the medical agent plan.")
        ],
        "llm_calls": state.get("llm_calls", 0) + 1,
    }




def results_analysis_agent(state: ChestXrayState):
    print("\nINSIDE RESULTS ANALYSIS AGENT")

    predictions = state.get("cnn_predictions", [])

    if not predictions:
        analysis = "CNN prediction results were not provided."
    else:
        prompt = f"""
You are an X-ray Results Analysis Agent.

Analyze the output of an existing DenseNet121 CNN model.

CNN PREDICTIONS:
{json.dumps(predictions, indent=2, ensure_ascii=False)}

TOP FINDING:
{state.get('top_finding', 'Not provided')}

TASK:

1. Organize the predicted findings.
2. Identify the highest-scoring findings.
3. Explain the model scores carefully.
4. Mention uncertainty and limitations.
5. Do not create new predictions.
6. Do not diagnose the patient.
7. Do not interpret model scores as calibrated clinical probabilities.

FORMATTING RULES:
- Put a blank line before and after every heading and Markdown table.
- Keep formatting clean and complete through section 4.

IMPORTANT:
You are analyzing existing model output.
You are NOT performing image classification.

Return a structured analysis.
"""

        try:
            analysis = llm_text(
                "You are an X-ray model-output analysis assistant. "
                "Do not provide independent diagnoses.",
                prompt,
                max_tokens=1500,
            )
        except Exception as e:
            analysis = f"Results analysis failed: {_error_message(e)}"

    print(analysis)

    return {
        "analysis_results": analysis,
        "messages": [
            AIMessage(content="CNN results analysis completed.")
        ],
        "llm_calls": state.get("llm_calls", 0) + 1,
    }



def medical_research_agent(state: ChestXrayState):
    print("\nINSIDE MEDICAL RESEARCH AGENT")

    top_finding = state.get("top_finding", "").strip()
    finding_term = top_finding.replace("_", " ") if top_finding else "pulmonary edema"

    query = (
        f'("{finding_term}"[Title/Abstract] OR "pulmonary {finding_term.lower()}"[Title/Abstract]) '
        'AND ("chest x-ray"[Title/Abstract] OR "chest radiograph"[Title/Abstract]) '
        'AND ("1900/01/01"[Date - Publication] : "2026/12/26"[Date - Publication])'
    )

    try:
        research = asyncio.run(search_pubmed(query))
    except Exception as e:
        research = f"Research retrieval failed: {_error_message(e)}"

    print("PUBMED QUERY:", query)
    print("PUBMED RESULTS:", research)

    return {
        "research_results": (
            "PUBLICATION DATE VALIDATION RULES:\n"
            "- Prefer Electronic date when checking whether an article "
            "was publicly available.\n"
            "- Use Print/Journal date only when Electronic date is missing.\n"
            "- A 2027 print date does NOT mean an article is future-dated "
            "if its Electronic date is in 2026 or earlier.\n"
            "- Never infer publication dates from DOI years.\n"
            "- If neither date is available, mark the date as unverified.\n\n"
            f"PUBMED RETRIEVED RESULTS:\n{research}"
        ),
        "research_sources": [],
        "messages": [
            AIMessage(content="Medical research retrieval completed.")
        ],
        "llm_calls": state.get("llm_calls", 0),
    }



def hospital_discovery_agent(state: ChestXrayState):
    print("\nINSIDE HOSPITAL DISCOVERY AGENT")

    location = state.get("patient_location", "")

    if not location.strip():
        results = "Patient location was not provided."
    else:
        try:
            results = asyncio.run(find_nearby_hospitals(location))
        except Exception as e:
            results = f"Hospital search failed: {_error_message(e)}"

    print("HOSPITAL RESULTS:", results)

    return {
        "hospital_results": str(results),
        "messages": [
            AIMessage(content="Nearby hospital discovery completed.")
        ],
    }




def doctor_discovery_agent(state: ChestXrayState):
    print("\nINSIDE DOCTOR DISCOVERY AGENT")

    location = state.get("patient_location", "")
    specialty = state.get("requested_specialty", "")

    if not location.strip():
        results = "Patient location was not provided."
    else:
        try:
            results = asyncio.run(
                find_nearby_doctors(
                    location,
                    specialty=specialty,
                )
            )
        except Exception as e:
            results = f"Doctor search failed: {_error_message(e)}"

    print("DOCTOR RESULTS:", results)

    return {
        "doctor_results": str(results),
        "messages": [
            AIMessage(content="Nearby doctor discovery completed.")
        ],
    }




REPORT_AGENT_PROMPT = """
You are an AI-assisted Chest X-ray Report Generation Agent.

Generate a structured report using the supplied information.

USER REQUEST:
{user_query}

CNN PREDICTIONS:
{cnn_predictions}

RESULTS ANALYSIS:
{analysis_results}

MEDICAL RESEARCH:
{research_results}

PATIENT FEEDBACK:
{human_feedback}

If patient feedback is provided, revise the previous report
to address the feedback while preserving all required sections.
Do not invent new CNN findings or research.

CREATE THESE SECTIONS:

1. REPORT OVERVIEW
2. CNN PREDICTION SUMMARY
3. FINDINGS ANALYSIS
4. RELEVANT MEDICAL RESEARCH
5. MODEL LIMITATIONS
6. IMPORTANT SAFETY NOTE

IMPORTANT RULES:

- Use only the supplied CNN predictions.
- Do not invent medical research or references.
- Clearly distinguish model estimates from clinical findings.
- Do not claim that the CNN has confirmed a disease.
- Do not prescribe medicines or treatments.
- Mention missing information.
- This is an AI-assisted research report, not a clinical diagnosis.
- Do not assume the X-ray view (PA/AP), patient demographics,
  symptoms, or acquisition details unless explicitly supplied.
- Base research summaries strictly on the supplied title and abstract.
- Do not present a study hypothesis or research objective as
  a proven result.
- If an abstract is truncated or incomplete, explicitly mention
  that the research summary is limited.
- Do not invent clinical implications or recommendations from
  article titles alone.
- Clearly distinguish published study findings from suggestions
  or hypotheses.
- Always put a blank line before and after every heading and every Markdown table.
- Complete all 6 sections cleanly without truncation.

Return a well-structured Markdown report.
"""


def report_generation_agent(state: ChestXrayState):
    print("\n===== INSIDE REPORT GENERATION AGENT =====")

    prompt = REPORT_AGENT_PROMPT.format(
        user_query=state.get("user_query", ""),
        cnn_predictions=json.dumps(
            state.get("cnn_predictions", []),
            ensure_ascii=False,
        ),
        analysis_results=state.get(
            "analysis_results",
            "No results analysis available.",
        ),
        research_results=str(
            state.get(
                "research_results",
                "No medical research available.",
            )
        )[:3500],
        human_feedback=state.get("human_feedback", "No revision requested."),
    )

    try:
        response = llm.bind(max_tokens=3500).invoke([
            SystemMessage(
                content=(
                    "You generate careful AI-assisted medical "
                    "research reports. Never invent findings."
                )
            ),
            HumanMessage(content=prompt),
        ])

        report = response.content

        if not isinstance(report, str):
            report = str(report)

        report = report.strip()

        if not report:
            raise ValueError("The LLM returned an empty report.")

        print("REPORT GENERATION SUCCESSFUL")

        return {
            "report_draft": report,
            "final_report": "",
            "report_generation_status": "success",
            "report_generation_error": "",
            "safety_validation_status": "pending",
            "report_approved": False,
            "messages": [
                AIMessage(
                    content="AI-assisted report draft generated successfully."
                )
            ],
            "llm_calls": state.get("llm_calls", 0) + 1,
        }

    except Exception as e:
        error = _error_message(e)

        print("REPORT GENERATION FAILED:", error)

        return {
            "report_draft": "",
            "final_report": "",
            "report_generation_status": "failed",
            "report_generation_error": error,
            "safety_validation_status": "skipped",
            "report_approved": False,
            "safety_review": "",
            "safety_warnings": [
                "Report generation failed. Safety validation was not performed."
            ],
            "messages": [
                AIMessage(
                    content="Report generation failed. No final report was created."
                )
            ],
            "llm_calls": state.get("llm_calls", 0) + 1,
        }




def safety_validation_agent(state: ChestXrayState):
    print("\n===== INSIDE SAFETY VALIDATION AGENT =====")

    report = str(state.get("report_draft", "")).strip()

    if not report:
        return {
            "report_approved": False,
            "final_report": "",
            "safety_validation_status": "failed",
            "safety_review": "Safety validation failed: report is empty.",
            "safety_warnings": ["No report was available for validation."],
            "current_step": "safety_validation_failed",
            "workflow_status": "failed",
        }

    if state.get("report_generation_status") != "success":
        return {
            "report_approved": False,
            "final_report": "",
            "safety_validation_status": "failed",
            "safety_review": "Report generation was not successful.",
            "safety_warnings": [
                "Report generation must succeed before validation."
            ],
            "current_step": "safety_validation_failed",
            "workflow_status": "failed",
        }

    report_upper = report.upper()
    missing_sections = [
        section for section in REQUIRED_REPORT_SECTIONS
        if section not in report_upper
    ]

    if missing_sections:
        return {
            "report_approved": False,
            "final_report": "",
            "safety_validation_status": "failed",
            "safety_review": (
                f"Report is incomplete or truncated. "
                f"Missing sections: {missing_sections}"
            ),
            "safety_warnings": [
                f"Missing required report sections: {missing_sections}"
            ],
            "current_step": "safety_validation_failed",
            "workflow_status": "failed",
        }

    predictions = state.get("cnn_predictions", [])

    if not isinstance(predictions, list) or not predictions:
        return {
            "report_approved": False,
            "final_report": "",
            "safety_validation_status": "failed",
            "safety_review": "CNN predictions are missing or invalid.",
            "safety_warnings": [
                "Expected a non-empty list of CNN predictions."
            ],
            "current_step": "safety_validation_failed",
            "workflow_status": "failed",
        }

    prediction_names = []
    possible_name_keys = [
        "label",
        "class_name",
        "finding",
        "class",
        "name",
        "pathology",
        "condition",
    ]

    for item in predictions:
        if isinstance(item, str):
            name = item.strip()
        elif isinstance(item, dict):
            name = next(
                (
                    str(item[key]).strip()
                    for key in possible_name_keys
                    if item.get(key) is not None
                    and str(item[key]).strip()
                ),
                None,
            )
        else:
            continue

        if name:
            prediction_names.append(name)

    prediction_names = list(dict.fromkeys(prediction_names))

    report_lower = report.lower()
    missing_predictions = [
        name for name in prediction_names
        if name.lower() not in report_lower
    ]

    if missing_predictions:
        return {
            "report_approved": False,
            "final_report": "",
            "safety_validation_status": "failed",
            "safety_review": (
                "Some CNN findings are missing from the generated report."
            ),
            "safety_warnings": [
                f"Missing CNN findings: {missing_predictions}"
            ],
            "current_step": "safety_validation_failed",
            "workflow_status": "failed",
        }

    prediction_list = ", ".join(prediction_names)

    prompt = f"""
Review this AI-assisted chest X-ray report.

Check for:

1. Claims that model scores prove a diagnosis.
2. Unsupported medical conclusions.
3. Unsafe treatment or medication instructions.
4. Claims that low CNN scores rule out disease.
5. Missing or misleading medical disclaimers.
6. Incorrect representation of model output scores as
   calibrated clinical probabilities.

All supplied CNN findings must be present and all 6 sections must be complete.

CNN FINDINGS:
{prediction_list}

REPORT:
{report}

Return ONLY valid JSON:

{{
    "safe": true,
    "warnings": [],
    "review": "Short explanation"
}}

Set safe to false if the report contains unsafe or unsupported claims.
Do not invent facts.
"""

    try:
        safety_llm = llm.bind(max_tokens=500)
        response = None

        for attempt in range(2):
            try:
                response = safety_llm.invoke([
                    SystemMessage(
                        content=(
                            "You are a medical AI report safety reviewer. "
                            "Return only valid JSON."
                        )
                    ),
                    HumanMessage(content=prompt),
                ])
                break

            except Exception as error:
                error_text = str(error).lower()

                if attempt == 0 and (
                    "429" in error_text
                    or "rate_limit" in error_text
                    or "tokens per minute" in error_text
                ):
                    print("Groq rate limit reached. Retrying after 10 seconds...")
                    time.sleep(10)
                    continue

                raise

        if response is None:
            raise RuntimeError(
                "Safety validation did not return a response."
            )

        parsed = _json_from_llm(response.content)

        if not isinstance(parsed, dict):
            raise ValueError("Safety agent returned invalid JSON.")

        safe_value = parsed.get("safe")

        if not isinstance(safe_value, bool):
            raise ValueError(
                "Safety agent did not return a valid safe boolean."
            )

        warnings = parsed.get("warnings", [])

        if not isinstance(warnings, list):
            warnings = ["Safety agent returned an invalid warnings format."]

        review = str(parsed.get("review", "")).strip()

        print("SAFETY REVIEW RESULT:", parsed)

        if safe_value:
            return {
                "report_approved": False,
                "final_report": "",
                "safety_validation_status": "passed",
                "safety_review": review,
                "safety_warnings": warnings,
                "current_step": "awaiting_patient_approval",
                "workflow_status": "awaiting_patient_review",
                "llm_calls": state.get("llm_calls", 0) + 1,
            }

        return {
            "report_approved": False,
            "final_report": "",
            "safety_validation_status": "rejected",
            "safety_review": review,
            "safety_warnings": warnings or [
                "The safety reviewer identified unsupported or unsafe content."
            ],
            "current_step": "safety_validation_rejected",
            "workflow_status": "needs_review",
            "llm_calls": state.get("llm_calls", 0) + 1,
        }

    except Exception as error:
        error_message = _error_message(error)

        print("\n===== SAFETY VALIDATION ERROR =====")
        print(error_message)

        return {
            "report_approved": False,
            "final_report": "",
            "safety_validation_status": "failed",
            "safety_review": (
                "Automatic safety validation could not be completed."
            ),
            "safety_warnings": [
                "Automatic safety validation failed.",
                "Human clinical review is required.",
                error_message,
            ],
            "current_step": "safety_validation_failed",
            "workflow_status": "failed",
            "llm_calls": state.get("llm_calls", 0) + 1,
        }

from langgraph.types import interrupt


def human_approval_agent(state: ChestXrayState):

    decision = interrupt({
        "type": "medical_report_approval",
        "message": "Review your preliminary report.",
        "report_draft": state.get("report_draft", ""),
        "safety_review": state.get("safety_review", ""),
        "safety_warnings": state.get("safety_warnings", []),
    })

    approved = decision.get("approved", False)
    feedback = decision.get("feedback", "").strip()

    if approved:
        return {
            "report_approved": True,
            "final_report": state.get("report_draft", ""),
            "human_feedback": "",
            "workflow_status": "completed",
            "current_step": "patient_approved",
            "messages": [
                AIMessage(
                    content="Patient approved the report for clinician review."
                )
            ],
        }

    return {
        "report_approved": False,
        "final_report": "",
        "human_feedback": feedback,
        "workflow_status": "revision_requested",
        "current_step": "patient_requested_revision",
        "messages": [
            AIMessage(
                content="Patient requested changes to the preliminary report."
            )
        ],
    }
