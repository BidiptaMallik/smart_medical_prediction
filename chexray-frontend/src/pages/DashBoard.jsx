
import { useCallback, useEffect, useRef, useState } from 'react';

import './Dashboard.css';
import './Dashboard.extra.css';

import ScanFrame from '../components/ScanFrame';
import PredictionBar from '../components/PredictionBar';
import AgenticReport from '../components/AgenticReport';
import PageBackdrop from '../components/PageBackdrop';

const API_URL = import.meta.env.VITE_API_URL || 'http://127.0.0.1:8000';
const PREDICTION_TIMEOUT = 180000;

export default function Dashboard() {
  const [imageUrl, setImageUrl] = useState(null);
  const [status, setStatus] = useState('idle');
  const [result, setResult] = useState(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [dragActive, setDragActive] = useState(false);

  const inputRef = useRef(null);
  const controllerRef = useRef(null);
  const imageUrlRef = useRef(null);

  // Cleanup only when the Dashboard unmounts.
  useEffect(() => {
    return () => {
      controllerRef.current?.abort();

      if (imageUrlRef.current) {
        URL.revokeObjectURL(imageUrlRef.current);
        imageUrlRef.current = null;
      }
    };
  }, []);

  // Run the existing DenseNet121 prediction endpoint.
  const runPrediction = useCallback(async (file) => {
    if (!file) return;

    // Cancel any previous prediction request.
    controllerRef.current?.abort();

    const controller = new AbortController();
    controllerRef.current = controller;

    const timeoutId = setTimeout(() => {
      controller.abort();
    }, PREDICTION_TIMEOUT);

    // Create and update the image preview.
    const newImageUrl = URL.createObjectURL(file);

    if (imageUrlRef.current) {
      URL.revokeObjectURL(imageUrlRef.current);
    }

    imageUrlRef.current = newImageUrl;

    setImageUrl(newImageUrl);
    setErrorMsg('');
    setResult(null);
    setStatus('scanning');

    const formData = new FormData();
    formData.append('file', file);

    try {
      const res = await fetch(`${API_URL}/predict`, {
        method: 'POST',
        body: formData,
        signal: controller.signal,
      });

      const responseText = await res.text();

      let predictionResult;

      try {
        predictionResult = JSON.parse(responseText);
      } catch {
        throw new Error(
          'The backend returned an invalid response. Check the FastAPI terminal.'
        );
      }

      if (!res.ok) {
        throw new Error(
          predictionResult.detail ||
          `Prediction failed with HTTP status ${res.status}.`
        );
      }

      if (
        !Array.isArray(predictionResult.predictions) ||
        predictionResult.predictions.length === 0
      ) {
        throw new Error(
          'The prediction API did not return any CNN findings.'
        );
      }

      if (!predictionResult.top_finding) {
        throw new Error(
          'The prediction API did not return the strongest finding.'
        );
      }

      setResult(predictionResult);
      setStatus('done');

    } catch (err) {
      if (err.name === 'AbortError') {
        if (controllerRef.current === controller) {
          setErrorMsg(
            'The prediction request timed out or was cancelled. Check the backend terminal and try again.'
          );
          setStatus('error');
        }
      } else {
        setErrorMsg(
          err.message === 'Failed to fetch'
            ? `Could not reach the API at ${API_URL}. Is the backend running?`
            : err.message || 'An unexpected prediction error occurred.'
        );

        setStatus('error');
      }
    } finally {
      clearTimeout(timeoutId);

      if (controllerRef.current === controller) {
        controllerRef.current = null;
      }
    }
  }, []);

  // Handle uploaded image.
  const handleFile = (fileList) => {
    const file = fileList?.[0];

    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setErrorMsg('That file is not an image.');
      setStatus('error');
      return;
    }

    runPrediction(file);
  };

  // Drag and drop.
  const onDrop = (event) => {
    event.preventDefault();
    setDragActive(false);
    handleFile(event.dataTransfer.files);
  };

  // Reset the Dashboard.
  const reset = () => {
    controllerRef.current?.abort();
    controllerRef.current = null;

    if (imageUrlRef.current) {
      URL.revokeObjectURL(imageUrlRef.current);
      imageUrlRef.current = null;
    }

    setImageUrl(null);
    setResult(null);
    setStatus('idle');
    setErrorMsg('');

    if (inputRef.current) {
      inputRef.current.value = '';
    }
  };

  return (
    <div className="dash">
      <PageBackdrop variant="dashboard" />

      <div className="dash__toolbar">
        <span className="dash__eyebrow mono">
          IMAGING READER
        </span>

        <span className="dash__status mono">
          {statusLabel(status)}
        </span>
      </div>

      <div className="dash__grid">

        {/* LEFT SIDE: X-RAY UPLOAD AND VIEWER */}
        <div className="dash__viewer-col">
          <div
            className={`dash__dropzone ${
              dragActive ? 'dash__dropzone--active' : ''
            }`}
            onDragOver={(event) => {
              event.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={onDrop}
          >
            <ScanFrame
              scanning={status === 'scanning'}
              label={frameLabel(status)}
            >
              {imageUrl ? (
                <img
                  src={imageUrl}
                  alt="Uploaded chest X-ray"
                  className="dash__image"
                />
              ) : (
                <div className="dash__placeholder">
                  <p className="mono">
                    Drop a chest X-ray here
                  </p>

                  <p className="dash__placeholder-sub">
                    or
                  </p>

                  <button
                    type="button"
                    className="dash__browse"
                    onClick={() => inputRef.current?.click()}
                  >
                    Browse file
                  </button>
                </div>
              )}
            </ScanFrame>
          </div>

          <input
            ref={inputRef}
            type="file"
            accept="image/*"
            hidden
            onChange={(event) => {
              handleFile(event.target.files);
              event.target.value = '';
            }}
          />

          {imageUrl && (
            <button
              type="button"
              className="dash__reset mono"
              onClick={reset}
            >
              ↺ New scan
            </button>
          )}

          {errorMsg && (
            <p className="dash__error" role="alert">
              {errorMsg}
            </p>
          )}
        </div>

        {/* RIGHT SIDE: ORIGINAL CNN FINDINGS */}
        <div className="dash__results-col">
          <h2 className="dash__results-title">
            Findings
          </h2>

          {status === 'idle' && (
            <p className="dash__empty">
              Results will appear here once a scan is uploaded.
            </p>
          )}

          {status === 'scanning' && (
            <p className="dash__empty">
              Running the fourteen-way comparison…
            </p>
          )}

          {status === 'done' && result && (
            <>
              <div className="dash__top-finding">
                <span className="dash__top-finding-eyebrow mono">
                  Strongest signal
                </span>

                <span className="dash__top-finding-name">
                  {result.top_finding}
                </span>
              </div>

              <div className="dash__bars">
                {result.predictions.map((prediction, index) => (
                  <PredictionBar
                    key={prediction.pathology}
                    pathology={prediction.pathology}
                    probability={prediction.probability}
                    rank={index}
                    delay={index * 45}
                  />
                ))}
              </div>
            </>
          )}
        </div>
      </div>

      {/* AI REPORT */}
      {status === 'done' && result && (
        <AgenticReport
          key={`${result.top_finding}-${result.predictions?.[0]?.probability ?? ''}`}
          predictions={result.predictions}
          topFinding={result.top_finding}
        />
      )}

      
    </div>
  );
}

// Dashboard status labels.
function statusLabel(status) {
  switch (status) {
    case 'scanning':
      return 'ANALYZING';

    case 'done':
      return 'COMPLETE';

    case 'error':
      return 'ERROR';

    default:
      return 'READY';
  }
}

// X-ray viewer labels.
function frameLabel(status) {
  switch (status) {
    case 'scanning':
      return 'Scanning…';

    case 'done':
      return 'Scan complete';

    default:
      return 'Awaiting input';
  }
}
