# Chest X-ray Disease Prediction System

A full-stack AI-powered chest X-ray analysis application combining **deep learning, multi-agent AI workflows, medical research retrieval, and local conversational AI**.

The system uses a fine-tuned DenseNet121 model to estimate the likelihood of 14 common chest conditions from frontal chest X-ray images. An additional agentic AI workflow helps analyze prediction results, retrieve relevant medical research, generate structured reports, validate medical content, and discover relevant healthcare providers.

> **Research Prototype — Not a Diagnostic Tool.** This project is an experimental AI system trained on a small public sample of 5,606 images. Model predictions are estimates based on learned patterns and have not been validated against radiologist-confirmed diagnoses. The application is not clinically validated, not intended for medical decision-making, and must not replace professional medical evaluation.

## Features

### 1. Deep Learning-Based Chest X-ray Analysis
- Multi-label classification across 14 chest pathology classes.
- Fine-tuned DenseNet121 with an ImageNet-pretrained backbone.
- Partially unfrozen backbone for domain-specific feature learning.
- Class-imbalance-aware weighted loss.
- Early stopping using validation AUROC.
- Ranked prediction probabilities with individual pathology scores.
- PyTorch-based inference through FastAPI.

### 2. Multi-Agent AI Healthcare Workflow
An agentic AI architecture built with LangGraph and Groq-powered language models.

The workflow includes specialized agents:

- **Supervisor Agent:** Determines which agents are required for a user request and coordinates execution.
- **Results Analysis Agent:** Interprets the CNN prediction scores and provides explanations of model findings.
- **Medical Research Agent:** Retrieves relevant medical literature using PubMed.
- **Report Generation Agent:** Produces structured chest radiograph report drafts using available patient information and model predictions.
- **Safety Validation Agent:** Reviews generated reports for missing information, unsupported claims, and safety concerns.

Additional workflow capabilities:
- Conditional agent execution and orchestration.
- Structured state management.
- Human-in-the-loop report review and approval.
- PostgreSQL-backed workflow checkpointing.
- Feedback and workflow status tracking.

**Important:** The agents supplement the CNN's predictions. They do not independently diagnose patients or convert model estimates into confirmed clinical findings.

### 3. Medical Research Integration
- PubMed integration through a custom Model Context Protocol (MCP) server.
- Medical literature retrieval for relevant conditions.
- Research-supported explanations with source references.
- Additional context for understanding predicted findings.

### 4. AI Medical Report Generation
- Structured chest radiograph report drafts.
- Uses available patient-provided information and CNN prediction scores.
- Required-fact validation.
- Safety review before report approval.
- Template-based fallback when generated content is incomplete.
- Explicit handling of missing examination details.

The report generator does not receive or independently interpret the X-ray image. Image anatomy must therefore not be represented as having been assessed by a radiologist.

### 5. Local AI Chat Assistant
- Ollama-powered conversational assistant.
- Streams responses directly to the React frontend.
- Uses current scan prediction results as conversational context.
- Emergency and self-harm keyword checks provide fixed safety guidance.
- Runs locally without requiring an external LLM API key.

**The chatbot uses Ollama independently of the Groq-powered agentic workflow.**

### 6. Healthcare Provider Discovery
- Specialist discovery based on relevant medical requirements.
- Hospital and doctor search through MCP tools.
- Provider information displayed through the React frontend.
- Sample specialist profiles and appointment booking interface.
- Appointment email delivery support.
- Local `.eml` outbox fallback when SMTP is unavailable.

Provider profiles and booking functionality are demonstrative and should not be treated as verified real-world medical services.

### 7. Frontend
- React-based interactive dashboard.
- Image upload and prediction visualization.
- Animated pathology probability breakdown.
- AI-generated report presentation.
- Provider discovery interface.
- Appointment interface.
- Streaming chatbot responses.
- Responsive application layout.

## Tech Stack

| Category | Technologies |
|---|---|
| Deep Learning | PyTorch, Torchvision |
| CNN Architecture | DenseNet121 |
| Dataset | NIH ChestX-ray14 |
| Backend | Python, FastAPI, Uvicorn |
| Agentic AI | LangGraph, LangChain |
| LLM for Agents | Groq |
| Local Chatbot | Ollama |
| Medical Research | PubMed, MCP |
| Workflow Persistence | PostgreSQL |
| Frontend | React.js, JavaScript, Vite |
| Training | Google Colab, GPU |

## System Architecture

```text
                  React Frontend
                       |
             +---------+---------+
             |                   |
        X-ray Upload         AI Chat
             |                   |
         FastAPI              Ollama
             |
       DenseNet121 CNN
             |
      14 Pathology Scores
             |
       LangGraph Workflow
             |
       Supervisor Agent
             |
    +--------+---------+----------------+
    |                  |                |
 Results Analysis  Medical Research  Other Agents
    Agent              Agent          (as needed)
                         |
                    PubMed MCP
             |
       Report Generation
             |
       Safety Validation
             |
      Human Review/Approval
             |
       PostgreSQL Checkpoints
             |
       React Frontend
```

## How the CNN Works

```text
Upload Chest X-ray
        |
Image Preprocessing
(Resize to 224 x 224, Normalize)
        |
DenseNet121 Inference
        |
14 Independent Sigmoid Outputs
        |
Ranked Pathology Probabilities
        |
Results Displayed on React Dashboard
        |
Optional Agentic AI Analysis
```

The CNN performs multi-label classification, meaning multiple findings can receive high probability scores for the same image.

## Model Performance

| Metric | Value |
|---|---|
| Architecture | DenseNet121 |
| Dataset | NIH ChestX-ray14 sample |
| Total Dataset Images | 5,606 |
| Training Images | 4,462 |
| Number of Classes | 14 |
| Mean Validation AUROC | ~0.74 |
| Backbone | ImageNet-pretrained |
| Fine-tuning | Classifier + final dense block |
| Training Strategy | Weighted loss and early stopping |
| Data Split | Patient-level train/validation split |

Per-class performance varies significantly because of class imbalance.

- Stronger classes such as Emphysema, Edema, and Effusion achieve approximately 0.75–0.85 AUROC.
- Weaker, data-limited classes such as Fibrosis, Pneumonia, and Cardiomegaly achieve approximately 0.55–0.65 AUROC.

These results indicate that model performance is inconsistent across pathologies and should not be interpreted as clinical accuracy.

## Project Structure

```text
Smart_healthcare_system/
|
├── backend/
│   ├── app/
│   │   ├── main.py
│   │   ├── model.py
│   │   ├── config.py
│   │   ├── chat.py
│   │   ├── agentic_ai/
│   │   │   ├── agents.py
│   │   │   ├── config.py
│   │   │   ├── crew.py
│   │   │   ├── mcp_tools.py
│   │   │   ├── state.py
│   │   │   ├── tasks.py
│   │   │   ├── workflow.py
│   │   │   ├── feedback/
│   │   │   └── tools/
│   │   └── mcp_servers/
│   │       └── medical_mcp_server.py
│   │
│   ├── mcp_servers/
│   │   └── mcp-pubmed/
│   │       ├── main.py
│   │       ├── requirements.txt
│   │       ├── pyproject.toml
│   │       └── README.md
│   │
│   └── requirements.txt
│
├── chexray-frontend/
│   ├── src/
│   │   ├── components/
│   │   ├── pages/
│   │   ├── utils/
│   │   ├── App.jsx
│   │   └── api.js
│   └── package.json
│
└── .gitignore
```

## Installation and Setup

### 1. Clone the Repository

```bash
git clone https://github.com/BidiptaMallik/Smart_healthcare_system.git

cd Smart_healthcare_system
```

### 2. Backend Setup

Create and activate a virtual environment:

```bash
python -m venv venv

# Windows
venv\Scripts\activate
```

Install backend dependencies:

```bash
cd backend

pip install -r requirements.txt
```

Configure the backend environment variables in `backend/.env` according to your configuration.

Typical settings include:

```env
GROQ_API_KEY=your_groq_api_key
GROQ_MODEL=openai/gpt-oss-20b

DATABASE_URL=your_postgresql_connection_string

OLLAMA_BASE_URL=http://127.0.0.1:11434
OLLAMA_MODEL=llama3.2:3b
OLLAMA_TIMEOUT=120
```

Use the actual environment variable names required by your configuration files. Never commit real credentials.

### 3. PostgreSQL Setup

Configure PostgreSQL and create the database used by the agentic workflow.

Set the connection string in `backend/.env`:

```env
DATABASE_URL=postgresql://username:password@localhost:5432/medical
```

The LangGraph workflow uses PostgreSQL-backed checkpointing to persist workflow state and support human-in-the-loop execution.

### 4. Groq Setup

Obtain an API key from [Groq](https://console.groq.com/) and configure it in the backend environment.

Groq is used by the agentic AI workflow, not by the local chatbot.

### 5. Ollama Setup

Install [Ollama](https://ollama.com/) and download a local chat model:

```bash
ollama pull llama3.2:3b
```

Start Ollama and ensure it is accessible at:

```text
http://127.0.0.1:11434
```

The chatbot uses Ollama for local inference and streamed responses.

### 6. PubMed MCP Setup

Navigate to the PubMed MCP server:

```bash
cd mcp_servers/mcp-pubmed
```

Install its dependencies:

```bash
pip install -r requirements.txt
```

Optionally configure an NCBI API key using the server's `.env.example` as a reference.

### 7. Start the Backend

From the `backend` directory:

```bash
uvicorn app.main:app --reload
```

The backend will be available at:

```text
http://127.0.0.1:8000
```

### 8. Start the Frontend

Open another terminal:

```bash
cd chexray-frontend

npm install

npm run dev
```

Open the local Vite URL displayed in the terminal.

## Limitations and Safety Considerations

- The CNN is trained on a small sample of 5,606 images.
- NIH ChestX-ray14 labels are NLP-mined from radiology reports and are not equivalent to per-image radiologist-confirmed annotations.
- No external validation across hospitals, scanners, or patient populations has been performed.
- Performance varies considerably across the 14 classes.
- LLM-generated explanations and reports can contain errors or unsupported statements.
- PubMed retrieval provides research context, not patient-specific medical advice.
- Human approval in the application does not constitute clinician verification.
- Provider profiles and appointment functionality may contain demonstration data.
- The system is not clinically validated or regulatory-cleared.

**This application is intended exclusively for educational and research purposes. It must not be used to diagnose, treat, or make decisions about real patients.**

## Author

**Bidipta Mallik**

Computer Science Undergraduate | AI/ML and Full-Stack Development

GitHub: [BidiptaMallik](https://github.com/BidiptaMallik)

---

*Built as an experimental integration of computer vision, multi-agent AI orchestration, medical literature retrieval, and local language models.*