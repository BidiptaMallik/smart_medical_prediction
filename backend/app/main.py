
from fastapi import FastAPI, File, UploadFile, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.concurrency import run_in_threadpool
from pydantic import BaseModel

from app.consult import router as consult_router
from app.chat import router as chat_router

from app.agentic_ai.workflow import (
    run_medical_workflow,
    resume_medical_workflow,
)

from app.model import predict_from_bytes
from app.config import PATHOLOGIES


app = FastAPI(title="Chest X-ray Disease Prediction API")


app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


app.include_router(consult_router)
app.include_router(chat_router)




class Prediction(BaseModel):
    pathology: str
    probability: float


class AgenticReportRequest(BaseModel):
    user_query: str
    predictions: list[Prediction]
    top_finding: str
    patient_location: str = ""
    requested_specialty: str = ""


class AgenticReportApprovalRequest(BaseModel):
    thread_id: str
    approved: bool
    feedback: str = ""


class PredictionResponse(BaseModel):
    predictions: list[Prediction]
    top_finding: str




@app.get("/")
def root():
    return {
        "status": "ok",
        "message": "Chest X-ray prediction API is running"
    }


@app.get("/health")
def health():
    return {
        "status": "healthy",
        "pathologies_supported": PATHOLOGIES
    }




@app.post("/predict", response_model=PredictionResponse)
async def predict(file: UploadFile = File(...)):

    if not file.content_type or not file.content_type.startswith("image/"):
        raise HTTPException(
            status_code=400,
            detail="File must be an image"
        )

    try:
        image_bytes = await file.read()

        if not image_bytes:
            raise HTTPException(
                status_code=400,
                detail="Uploaded image is empty"
            )

        
        results = await run_in_threadpool(
            predict_from_bytes,
            image_bytes
        )

        if not results:
            raise HTTPException(
                status_code=500,
                detail="The CNN model returned no predictions"
            )

        return PredictionResponse(
            predictions=results,
            top_finding=results[0]["pathology"]
        )

    except HTTPException:
        raise

    except Exception as e:
        print(f"CNN PREDICTION ERROR: {repr(e)}")

        raise HTTPException(
            status_code=500,
            detail=f"Could not process image: {str(e)}"
        )

    finally:
        await file.close()




@app.post("/agentic-report")
async def generate_agentic_report(payload: AgenticReportRequest):

    try:
        result = await run_in_threadpool(
            run_medical_workflow,
            payload.user_query,
            [p.model_dump() for p in payload.predictions],
            payload.top_finding,
            payload.patient_location,
            payload.requested_specialty
        )

        return result

    except Exception as e:
        print(f"AGENTIC WORKFLOW ERROR: {repr(e)}")

        raise HTTPException(
            status_code=500,
            detail=f"Agentic workflow failed: {str(e)}"
        )




@app.post("/agentic-report/approval")
async def approve_agentic_report(payload: AgenticReportApprovalRequest):

    if not payload.thread_id.strip():
        raise HTTPException(
            status_code=400,
            detail="Thread ID is required."
        )

    try:
        result = await run_in_threadpool(
            resume_medical_workflow,
            payload.thread_id,
            payload.approved,
            payload.feedback
        )

        return result

    except Exception as e:
        print(f"REPORT APPROVAL ERROR: {repr(e)}")

        raise HTTPException(
            status_code=500,
            detail=f"Could not resume medical workflow: {str(e)}"
        )
