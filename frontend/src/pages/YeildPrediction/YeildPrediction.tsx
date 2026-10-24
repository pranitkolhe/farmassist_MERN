import React, { useState, useEffect } from 'react';
import { useIonRouter } from '@ionic/react';
import './YeildPrediction.css';
import Footer from '../../components/Footer';
import API, { apiError } from '../../services/api';

interface Crop {
  id: string;
  name: string;
  area: string;
  areaAcres?: number;
  status: 'Good' | 'Fair' | 'Poor' | 'Unknown';
  growthProgress: number;
  predictedYield: string;
  qualityScore: string;
  harvestDate: string;

  detailedAnalysis?: {
    soilHealth: number;
    waterStatus: number;
    pestRisk: string;
    weatherImpact: string;
    activityStats?: {
      total: number;
      completed: number;
      pending: number;
    };
    nextActivity?: {
      title: string;
      date: string;
      type: string;
    } | null;
    completedList?: string[];
    recommendations: string[];
    nutrients: {
      nitrogen: number;
      phosphorus: number;
      potassium: number;
    };
  };
}

const YieldDashboard: React.FC = () => {
  const router = useIonRouter();

  const [selectedCrop, setSelectedCrop] = useState<Crop | null>(null);
  const [showAnalysis, setShowAnalysis] = useState(false);
  const [crops, setCrops] = useState<Crop[]>([]);
  const [loading, setLoading] = useState(true);

  const [error, setError] = useState('');

  useEffect(() => {
    const fetchYieldData = async () => {
      try {
        const res = await API.get<{ crops: Crop[] }>('/yield-prediction/me');
        setCrops(res.data.crops || []);
      } catch (err) {
        setError(apiError(err, 'Could not load yield predictions'));
      } finally {
        setLoading(false);
      }
    };

    fetchYieldData();
  }, []);

  /* =========================
        SUMMARY CALCULATIONS
     ========================= */
  const totalExpectedYield = crops.reduce((sum, crop) => {
    const yieldValue = parseFloat(crop.predictedYield);
    return sum + (isNaN(yieldValue) ? 0 : yieldValue);
  }, 0);

  const totalArea = crops.reduce((sum, crop) => sum + (crop.areaAcres ?? (parseFloat(crop.area) || 0)), 0);

  const activeCropsCount = crops.length;

  /* =========================
        ACTIONS
     ========================= */
  const handleBack = () => {
    router.push('/home', 'back');
  };

  const handleViewAnalysis = (cropId: string) => {
    const crop = crops.find(c => c.id === cropId);
    if (crop) {
      setSelectedCrop(crop);
      setShowAnalysis(true);
    }
  };

  const handleCloseAnalysis = () => {
    setShowAnalysis(false);
    setTimeout(() => setSelectedCrop(null), 300);
  };

  const getStatusClass = (status: string) => {
    return (status || 'good').toLowerCase();
  };

  return (
    <div className="yield-monitoring">
      {/* Header */}
      <header className="yield-header">
        <button className="back-button" onClick={handleBack} title="Go back">
          ‹
        </button>
        <h1>Yield Prediction & Monitoring</h1>
      </header>

      <main className="yield-content">
        {/* Loading State */}
        {loading ? (
          <div className="yield-loading-state">
            <span className="yield-spinner"></span>
            <p>Analyzing farm parameters & calculating yield predictions...</p>
          </div>
        ) : error ? (
          <div className="fa-alert error">{error}</div>
        ) : (
          <>
            {/* Summary Cards */}
            <div className="summary-cards">
              <div className="summary-card">
                <div className="summary-card-header">
                  <span className="summary-card-icon">📈</span>
                  <span className="summary-card-label">Total Expected Yield</span>
                </div>
                <div className="summary-card-value">
                  {totalExpectedYield.toFixed(1)} tons
                </div>
                <div className="summary-card-subtitle">
                  Across {activeCropsCount} active crop{activeCropsCount === 1 ? '' : 's'}
                </div>
              </div>

              <div className="summary-card">
                <div className="summary-card-header">
                  <span className="summary-card-icon">📍</span>
                  <span className="summary-card-label">Total Active Cultivation</span>
                </div>
                <div className="summary-card-value">
                  {totalArea.toFixed(1)} acres
                </div>
                <div className="summary-card-detail">
                  {activeCropsCount} crops active in rotation
                </div>
              </div>
            </div>

            {/* Crops List */}
            <div className="section-header-row">
              <h2 className="section-title">Your Monitored Crops</h2>
              <button
                type="button"
                className="calendar-shortcut-btn"
                onClick={() => router.push("/crop-calendar", "forward")}
              >
                📅 Open Crop Calendar →
              </button>
            </div>

            <div className="crops-list">
              {crops.map((crop) => {
                const stats = crop.detailedAnalysis?.activityStats;
                const hasSync = stats && stats.total > 0;

                return (
                  <div key={crop.id} className="crop-card">
                    <div className="crop-header">
                      <div className="crop-info">
                        <div className="crop-title-group">
                          <h3 className="crop-title">{crop.name}</h3>
                          {hasSync && (
                            <span className="activity-sync-pill">
                              ✓ {stats.completed}/{stats.total} Tasks Done
                            </span>
                          )}
                        </div>
                        <p className="crop-subtitle">{crop.area}</p>
                      </div>

                      <span className={`crop-status-badge ${getStatusClass(crop.status)}`}>
                        {crop.status}
                      </span>
                    </div>

                    {/* Growth Progress Section */}
                    <div className="growth-progress-section">
                      <div className="progress-label">
                        <span>Milestone Progress (Synced with Calendar)</span>
                        <span className="progress-percentage">{crop.growthProgress}%</span>
                      </div>

                      <div className="progress-bar-container">
                        <div
                          className="progress-bar-fill"
                          style={{ width: `${Math.min(100, Math.max(crop.growthProgress, 4))}%` }}
                        />
                      </div>
                    </div>

                    {/* Next Task Alert (if scheduled) */}
                    {crop.detailedAnalysis?.nextActivity && (
                      <div className="next-activity-banner">
                        <span className="next-activity-icon">⏰</span>
                        <span className="next-activity-text">
                          <strong>Next Field Task:</strong> {crop.detailedAnalysis.nextActivity.title}
                          <span className="next-activity-date"> ({crop.detailedAnalysis.nextActivity.date})</span>
                        </span>
                      </div>
                    )}

                    {/* Metrics Grid */}
                    <div className="crop-metrics">
                      <div className="metric-item">
                        <span className="metric-label">Predicted Yield</span>
                        <span className="metric-value">{crop.predictedYield}</span>
                      </div>

                      <div className="metric-item">
                        <span className="metric-label">Quality Score</span>
                        <span className="metric-value quality-score-val">{crop.qualityScore}</span>
                      </div>

                      <div className="metric-item">
                        <span className="metric-label">Expected Harvest</span>
                        <span className="metric-value harvest-date-val">{crop.harvestDate}</span>
                      </div>
                    </div>

                    {/* Analysis Button */}
                    <button
                      className="analysis-button"
                      onClick={() => handleViewAnalysis(crop.id)}
                    >
                      🔍 View Detailed Analysis & Field Diagnostics
                    </button>
                  </div>
                );
              })}
            </div>

            {/* Empty State */}
            {crops.length === 0 && (
              <div className="empty-state">
                <div className="empty-state-icon">🌾</div>
                <div className="empty-state-title">No crops registered yet</div>
                <div className="empty-state-text">
                  Add your first crop to track real-time yield forecasts and crop calendar activities.
                </div>
                <button
                  className="add-crop-cta-btn"
                  onClick={() => router.push("/add-crop", "forward")}
                >
                  + Add New Crop
                </button>
              </div>
            )}
          </>
        )}

        <div style={{ height: '80px' }}></div>
      </main>

      {/* ========================================================
          DETAILED ANALYSIS MODAL (SYNCHRONIZED WITH CROP CALENDAR)
         ======================================================== */}
      {showAnalysis && selectedCrop && (
        <div className="analysis-modal-overlay" onClick={handleCloseAnalysis}>
          <div className="analysis-modal" onClick={(e) => e.stopPropagation()}>
            <div className="analysis-modal-header">
              <div>
                <h2 className="analysis-modal-title">{selectedCrop.name} Yield Analysis</h2>
                <p className="analysis-modal-sub">{selectedCrop.area}</p>
              </div>
              <button
                type="button"
                className="close-modal-btn"
                onClick={handleCloseAnalysis}
                title="Close analysis"
              >
                ✕
              </button>
            </div>

            <div className="analysis-modal-content">
              {/* Activity & Calendar Sync Progress Box */}
              <div className="sync-status-box">
                <div className="sync-status-top">
                  <span className="sync-status-icon">📅</span>
                  <div>
                    <h4 className="sync-box-title">Crop Calendar Task Synchronization</h4>
                    <p className="sync-box-sub">
                      {selectedCrop.detailedAnalysis?.activityStats?.total
                        ? `${selectedCrop.detailedAnalysis.activityStats.completed} of ${selectedCrop.detailedAnalysis.activityStats.total} field tasks completed`
                        : "No calendar generated yet. Generate schedule to track tasks."}
                    </p>
                  </div>
                </div>

                {selectedCrop.detailedAnalysis?.nextActivity && (
                  <div className="sync-next-task">
                    <span className="sync-tag-label">Next Action:</span>
                    <span className="sync-tag-val">
                      {selectedCrop.detailedAnalysis.nextActivity.title} on {selectedCrop.detailedAnalysis.nextActivity.date}
                    </span>
                  </div>
                )}
              </div>

              {/* Health & Environmental Indicators */}
              <h3 className="modal-section-title">Field Vitality & Health Indices</h3>
              <div className="health-metrics-grid">
                <div className="health-metric">
                  <div className="metric-header">
                    <span>🌱 Soil Health Index</span>
                    <span className="metric-percentage">
                      {selectedCrop.detailedAnalysis?.soilHealth ?? 80}%
                    </span>
                  </div>
                  <div className="metric-bar-container">
                    <div
                      className="metric-bar-fill soil-bar-fill"
                      style={{ width: `${selectedCrop.detailedAnalysis?.soilHealth ?? 80}%` }}
                    />
                  </div>
                </div>

                <div className="health-metric">
                  <div className="metric-header">
                    <span>💧 Irrigation & Water Status</span>
                    <span className="metric-percentage">
                      {selectedCrop.detailedAnalysis?.waterStatus ?? 75}%
                    </span>
                  </div>
                  <div className="metric-bar-container">
                    <div
                      className="metric-bar-fill water-bar-fill"
                      style={{ width: `${selectedCrop.detailedAnalysis?.waterStatus ?? 75}%` }}
                    />
                  </div>
                </div>

                <div className="health-summary-row">
                  <div className="summary-pill-box">
                    <span className="pill-box-label">Pest & Disease Risk</span>
                    <span className={`pest-risk-pill risk-${(selectedCrop.detailedAnalysis?.pestRisk || 'low').toLowerCase()}`}>
                      🛡️ {selectedCrop.detailedAnalysis?.pestRisk ?? "Low"}
                    </span>
                  </div>

                  <div className="summary-pill-box">
                    <span className="pill-box-label">Weather Impact</span>
                    <span className="weather-impact-val">
                      ☀️ {selectedCrop.detailedAnalysis?.weatherImpact ?? "Stable"}
                    </span>
                  </div>
                </div>
              </div>

              {/* Soil Nutrients (NPK) Readings */}
              <h3 className="modal-section-title">Soil Nutrient Status (kg/ha)</h3>
              <div className="nutrients-grid">
                <div className="nutrient-card">
                  <span className="nutrient-name">Nitrogen (N)</span>
                  <span className="nutrient-val">
                    {selectedCrop.detailedAnalysis?.nutrients?.nitrogen ?? 60}
                  </span>
                  <span className="nutrient-status">
                    {(selectedCrop.detailedAnalysis?.nutrients?.nitrogen ?? 60) >= 45 ? "Optimal" : "Low"}
                  </span>
                </div>

                <div className="nutrient-card">
                  <span className="nutrient-name">Phosphorus (P)</span>
                  <span className="nutrient-val">
                    {selectedCrop.detailedAnalysis?.nutrients?.phosphorus ?? 40}
                  </span>
                  <span className="nutrient-status">
                    {(selectedCrop.detailedAnalysis?.nutrients?.phosphorus ?? 40) >= 30 ? "Optimal" : "Low"}
                  </span>
                </div>

                <div className="nutrient-card">
                  <span className="nutrient-name">Potassium (K)</span>
                  <span className="nutrient-val">
                    {selectedCrop.detailedAnalysis?.nutrients?.potassium ?? 40}
                  </span>
                  <span className="nutrient-status">
                    {(selectedCrop.detailedAnalysis?.nutrients?.potassium ?? 40) >= 30 ? "Optimal" : "Low"}
                  </span>
                </div>
              </div>

              {/* Actionable Agronomic Recommendations */}
              <h3 className="modal-section-title">Scientific Field Recommendations</h3>
              <div className="recommendations-container">
                {selectedCrop.detailedAnalysis?.recommendations && selectedCrop.detailedAnalysis.recommendations.length > 0 ? (
                  selectedCrop.detailedAnalysis.recommendations.map((tip, idx) => (
                    <div key={idx} className="recommendation-row">
                      <span className="rec-bullet">✓</span>
                      <p className="rec-text">{tip}</p>
                    </div>
                  ))
                ) : (
                  <p className="rec-text">Soil and field parameters are within healthy thresholds. Continue scheduled crop management.</p>
                )}
              </div>
            </div>

            <div className="analysis-modal-footer">
              <button
                type="button"
                className="modal-action-btn primary"
                onClick={() => {
                  handleCloseAnalysis();
                  router.push("/crop-calendar", "forward");
                }}
              >
                Go to Crop Calendar
              </button>
              <button
                type="button"
                className="modal-action-btn secondary"
                onClick={handleCloseAnalysis}
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      <Footer />
    </div>
  );
};

export default YieldDashboard;