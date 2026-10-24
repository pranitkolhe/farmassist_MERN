import React, { useMemo } from "react";
import { useIonRouter } from "@ionic/react";
import Footer from "../../components/Footer";
import { LAST_RESULT_KEY } from "./DiseaseDetection";
import "./DiseaseResult.css";

interface DiseaseResultData {
  disease?: string;
  crop?: string;
  severity?: string;
  confidence?: number | string;
  treatment?: string | string[];
  prevention?: string | string[];
  alternatives?: { disease: string; crop?: string; confidence: number }[];
  features_detected?: Record<string, string>;
  image?: string;
  scannedAt?: string;
}

const FEATURE_LABELS: Record<string, string> = {
  green_coverage: "Healthy green tissue",
  disease_lesions: "Lesions / dead tissue",
  yellow_patches: "Yellowing",
  rust_spots: "Rust-coloured spots",
};

const toList = (value?: string | string[]): string[] => {
  if (!value) return [];
  if (Array.isArray(value)) return value.filter(Boolean);
  return value
    .split(/\n|•/)
    .map((item) => item.replace(/^[\s\-*]+/, "").trim())
    .filter(Boolean);
};

const normalizeConfidence = (value?: number | string): number | null => {
  if (value === undefined || value === null || value === "") {
    return null;
  }

  const parsed = Number(value);

  if (!Number.isFinite(parsed)) return null;

  // Supports either 0–1 or 0–100 API values.
  const percentage = parsed >= 0 && parsed <= 1 ? parsed * 100 : parsed;

  return Math.max(0, Math.min(100, percentage));
};

const getSeverityClass = (severity?: string): string => {
  switch ((severity || "").toLowerCase()) {
    case "low":
    case "mild":
      return "severity-low";

    case "moderate":
    case "medium":
      return "severity-moderate";

    case "severe":
    case "high":
    case "critical":
      return "severity-high";

    default:
      return "severity-unknown";
  }
};

const DiseaseResult: React.FC = () => {
  const router = useIonRouter();
  const data: DiseaseResultData = useMemo(() => {
    try {
      return JSON.parse(sessionStorage.getItem(LAST_RESULT_KEY) || "{}");
    } catch {
      return {};
    }
  }, []);
  const newScan = () => router.push("/disease-detection", "back");

  const preventionList = toList(data.prevention);
  const treatmentList = toList(data.treatment);
  const confidence = normalizeConfidence(data.confidence);

  const diseaseName = data.disease || "Disease not identified";
  const cropName = data.crop || "Crop not specified";

  const isHealthy = /healthy/i.test(diseaseName);
  const features = Object.entries(data.features_detected || {});
  const alternatives = (data.alternatives || []).filter((a) => a.confidence >= 1);

  const displayDate = new Date(data.scannedAt || Date.now()).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });


  if (!data.disease) {
    return (
      <main className="disease-report-page">
        <div className="report-container">
          <section className="next-steps-card">
            <div className="next-steps-icon" aria-hidden="true">📸</div>
            <div>
              <h2>No scan to show</h2>
              <p>Upload a photo of a crop leaf to get a disease report.</p>
              <button type="button" className="primary-report-button" onClick={newScan}>
                Scan a leaf <span aria-hidden="true">→</span>
              </button>
            </div>
          </section>
        </div>
        <Footer />
      </main>
    );
  }

  return (
    <main className="disease-report-page">
      <div className="report-container">
        <button
          className="report-back-button"
          onClick={newScan}
          type="button"
        >
          <span aria-hidden="true">←</span> New Scan
        </button>

        <header className="report-header">
          <div className="report-eyebrow">
            <span className="report-eyebrow-dot" />
            FARMASSIST AI · CROP HEALTH
          </div>

          <h1>Crop Health Report</h1>

          <p>
            Review your crop's assessment and learn about possible next steps.
          </p>

          <span className="report-date">Report viewed {displayDate}</span>
        </header>

        {/* Diagnosis summary */}
        <section className="diagnosis-card">
          <div className="diagnosis-image-column">
            {data.image ? (
              <img
                className="diagnosis-image"
                src={data.image}
                alt="Leaf submitted for disease analysis"
              />
            ) : (
              <div className="diagnosis-image-placeholder" aria-hidden="true">
                🌱
              </div>
            )}

            <span className="image-caption">Submitted crop image</span>
          </div>

          <div className="diagnosis-details">
            <span className="section-eyebrow">PREDICTED CONDITION</span>

            <h2>{diseaseName}</h2>

            <p className="crop-label">
              <span aria-hidden="true">🌿</span> Crop: {cropName}
            </p>

            <div className="severity-row">
              <span className="field-label">Reported severity</span>

              <span
                className={`severity-badge ${getSeverityClass(data.severity)}`}
              >
                <span className="severity-dot" />
                {data.severity || "Not available"}
              </span>
            </div>

            <div className="confidence-block">
              <div className="confidence-heading">
                <span>AI prediction score</span>

                <strong>
                  {confidence !== null
                    ? `${confidence.toFixed(2)}%`
                    : "Not available"}
                </strong>
              </div>

              {confidence !== null && (
                <div
                  className="confidence-track"
                  role="progressbar"
                  aria-label="AI prediction score"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={confidence}
                >
                  <div
                    className="confidence-fill"
                    style={{ width: `${confidence}%` }}
                  />
                </div>
              )}

              <p className="confidence-note">
                This score reflects the model's prediction. It does not
                guarantee that the diagnosis is correct.
              </p>
            </div>
          </div>
        </section>

        {/* Overview */}
        <section className="report-section">
          <div className="section-heading">
            <span className="section-icon overview-icon" aria-hidden="true">
              ℹ
            </span>

            <div>
              <h2>Understanding the result</h2>
              <p>A simple overview of the predicted condition</p>
            </div>
          </div>

          <div className="overview-content">
            <p>
              The AI model has classified your uploaded image as{" "}
              <strong>{diseaseName}</strong>.
              {data.severity
                ? ` The returned assessment reports ${data.severity.toLowerCase()} severity.`
                : ""}
            </p>

            <p>
              Use this result as an initial screening assessment. Check the
              plant for matching symptoms and consider other possible causes
              before deciding on treatment.
            </p>
          </div>
        </section>

        {/* What the model measured on the leaf */}
        {features.length > 0 && (
          <section className="report-section">
            <div className="section-heading">
              <span className="section-icon symptoms-icon" aria-hidden="true">
                🔎
              </span>
              <div>
                <h2>What the scan found</h2>
                <p>Share of the leaf area showing each feature</p>
              </div>
            </div>

            <div className="feature-bars">
              {features.map(([key, value]) => {
                const pct = Math.min(100, parseFloat(value) || 0);
                return (
                  <div key={key} className="feature-bar">
                    <div className="feature-bar-head">
                      <span>{FEATURE_LABELS[key] || key.replace(/_/g, " ")}</span>
                      <strong>{value}</strong>
                    </div>
                    <div className="confidence-track">
                      <div className={`confidence-fill feature-${key}`} style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>

            {alternatives.length > 0 && !isHealthy && (
              <div className="alternatives">
                <span className="field-label">Other possibilities the model considered</span>
                <ul>
                  {alternatives.map((a) => (
                    <li key={a.disease}>
                      <span>{a.disease}</span>
                      <strong>{a.confidence.toFixed(1)}%</strong>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        )}

        {/* Action plan */}
        <div className="report-two-column">
          <section className="report-section action-card">
            <div className="section-heading">
              <span className="section-icon action-icon" aria-hidden="true">
                ✓
              </span>

              <div>
                <h2>Prevention & care</h2>
                <p>Steps to help reduce disease spread</p>
              </div>
            </div>

            {preventionList.length > 0 ? (
              <ul className="recommendation-list">
                {preventionList.map((item, index) => (
                  <li key={`${item}-${index}`}>
                    <span className="list-check" aria-hidden="true">
                      ✓
                    </span>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="empty-state">
                No prevention guidance was returned by the service.
              </p>
            )}
          </section>

          <section className="report-section action-card">
            <div className="section-heading">
              <span className="section-icon treatment-icon" aria-hidden="true">
                ✚
              </span>

              <div>
                <h2>Treatment guidance</h2>
                <p>Review options carefully before applying products</p>
              </div>
            </div>

            {treatmentList.length > 0 ? (
              <ul className="recommendation-list">
                {treatmentList.map((item, index) => (
                  <li key={`${item}-${index}`}>
                    <span className="list-check" aria-hidden="true">
                      •
                    </span>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="empty-state">
                No treatment guidance was returned by the service.
              </p>
            )}

            <div className="treatment-caution">
              <strong>Before applying a treatment</strong>
              <p>
                Confirm the disease and consult local agricultural guidance. Use
                only products approved for the crop and disease in your
                location, following the product label. Do not assume that a
                suggested treatment will cure the infection.
              </p>
            </div>
          </section>
        </div>

        {/* Next steps */}
        <section className="next-steps-card">
          <div className="next-steps-icon" aria-hidden="true">
            🌾
          </div>

          <div>
            <h2>What should you do next?</h2>

            <p>
              Compare the plant's symptoms with the reference information,
              inspect nearby plants, and seek confirmation from an agricultural
              expert if the symptoms are unclear or the condition is worsening.
            </p>

            <button
              type="button"
              className="primary-report-button"
              onClick={newScan}
            >
              Upload Another Image <span aria-hidden="true">→</span>
            </button>
          </div>
        </section>

        {/* Disclaimer */}
        <footer className="report-disclaimer">
          <span aria-hidden="true">⚠️</span>

          <div>
            <strong>AI-assisted assessment</strong>

            <p>
              This report is for informational purposes and is not a
              laboratory-confirmed diagnosis. Model predictions may be
              incorrect, especially for unclear images or unsupported crops.
              Confirm important decisions with a qualified agricultural
              professional.
            </p>
          </div>
        </footer>
      </div>
      <Footer />
    </main>
  );
};

export default DiseaseResult;
