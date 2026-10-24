import React, { useState, useEffect, useRef } from 'react';
import { useIonRouter } from '@ionic/react';
import './Weather.css';
import Footer from '../../components/Footer';
import API, { apiError } from '../../services/api';
import { getPosition } from '../../utils/geo';
import { weatherInfo } from '../../utils/format';

interface WeatherResponse {
  location: string;
  locationSource: 'gps' | 'profile';
  coords: { lat: number; lon: number };
  fetchedAt: string;
  current: {
    temperature: number;
    apparentTemperature?: number;
    humidity: number;
    windspeed: number;
    weathercode: number;
    time?: string;
  };
  daily: {
    time: string[];
    weathercode: number[];
    temperature_2m_max: number[];
    temperature_2m_min: number[];
    precipitation_probability_max: number[];
    precipitation_sum: number[];
    windspeed_10m_max: number[];
    sunrise?: string[];
    sunset?: string[];
    uv_index_max?: number[];
  };
  alerts: { type: string; title: string; description: string }[];
  advice: { category?: string; text: string }[];
}

interface Place {
  name: string;
  district: string;
  state: string;
  lat: number;
  lon: number;
  label: string;
}

type Target = { lat: number; lon: number } | null;

const CONDITION_STYLE = (code: number): { bgClass: string; tag: string } => {
  if (code <= 1) return { bgClass: 'condition-sunny', tag: 'Good sunshine for field work' };
  if (code <= 3) return { bgClass: 'condition-cloudy', tag: 'Mild sun, comfortable for field work' };
  if (code <= 48) return { bgClass: 'condition-fog', tag: 'Low visibility in the morning' };
  if (code <= 57) return { bgClass: 'condition-drizzle', tag: 'Damp leaves — delay foliar spray' };
  if (code <= 67 || (code >= 80 && code <= 82)) return { bgClass: 'condition-rain', tag: 'Rain active — avoid spraying' };
  if (code <= 77 || (code >= 85 && code <= 86)) return { bgClass: 'condition-snow', tag: 'Cold precipitation — protect crops' };
  return { bgClass: 'condition-thunder', tag: 'Lightning risk — stay out of open fields' };
};

const WeatherForecast: React.FC = () => {
  const router = useIonRouter();
  const [activeTab, setActiveTab] = useState<'overview' | 'forecast' | 'advisory'>('overview');
  const [weatherData, setWeatherData] = useState<WeatherResponse | null>(null);
  const [target, setTarget] = useState<Target>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState('');
  const [showLocationModal, setShowLocationModal] = useState<boolean>(false);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [searchDistrict, setSearchDistrict] = useState<string>('');
  const [places, setPlaces] = useState<Place[]>([]);
  const [searching, setSearching] = useState(false);
  const searchTimer = useRef<number | undefined>(undefined);

  const handleBack = () => {
    router.push('/home', 'back');
  };

  // target null → server resolves the farmer's registered district
  const fetchWeather = async (next: Target) => {
    try {
      setLoading(true);
      setError('');
      const res = await API.get<WeatherResponse>('/weather', {
        params: next ? { latitude: next.lat, longitude: next.lon } : {},
      });
      setWeatherData(res.data);
      setTarget(res.data.coords);
    } catch (err) {
      setError(apiError(err, 'Could not load weather'));
    } finally {
      setLoading(false);
      setIsRefreshing(false);
    }
  };

  useEffect(() => {
    (async () => {
      const pos = await getPosition(6000);
      fetchWeather(pos);
    })();
  }, []);

  // Debounced place search (any town or district in India)
  useEffect(() => {
    window.clearTimeout(searchTimer.current);
    const q = searchDistrict.trim();
    if (q.length < 2) {
      setPlaces([]);
      return;
    }
    setSearching(true);
    searchTimer.current = window.setTimeout(async () => {
      try {
        const res = await API.get<Place[]>('/weather/search', { params: { q } });
        setPlaces(res.data);
      } catch {
        setPlaces([]);
      } finally {
        setSearching(false);
      }
    }, 350);
  }, [searchDistrict]);

  const handleManualRefresh = () => {
    setIsRefreshing(true);
    fetchWeather(target);
  };

  const closeModal = () => {
    setShowLocationModal(false);
    setSearchDistrict('');
  };

  const handleSelectPlace = (place: Place) => {
    closeModal();
    fetchWeather({ lat: place.lat, lon: place.lon });
  };

  const handleUseGPS = async () => {
    closeModal();
    setLoading(true);
    const pos = await getPosition(10000);
    if (!pos) {
      setLoading(false);
      setError('Location permission is blocked. Allow location access in your browser or search for your district.');
      return;
    }
    fetchWeather(pos);
  };

  const handleUseProfile = () => {
    closeModal();
    fetchWeather(null);
  };

  const daily = weatherData?.daily;
  const code = weatherData?.current?.weathercode ?? 1;
  const currentCondition = { ...weatherInfo(code), ...CONDITION_STYLE(code) };
  const currentTemp = Math.round(weatherData?.current?.temperature ?? 0);
  const feelsLike = weatherData?.current?.apparentTemperature;
  const currentWind = Math.round(weatherData?.current?.windspeed ?? 0);
  const currentHumidity = Math.round(weatherData?.current?.humidity ?? 0);
  const currentRainProb = Math.round(daily?.precipitation_probability_max?.[0] ?? 0);
  const maxTempToday = Math.round(daily?.temperature_2m_max?.[0] ?? currentTemp);
  const minTempToday = Math.round(daily?.temperature_2m_min?.[0] ?? currentTemp);
  const uvToday = daily?.uv_index_max?.[0];
  const rainNext3 = Math.max(0, ...(daily?.precipitation_probability_max?.slice(0, 3) ?? [0]));
  const lastUpdated = weatherData
    ? new Date(weatherData.fetchedAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })
    : '';

  // Farming feasibility evaluation
  const sprayingSafe = currentWind < 18 && currentRainProb < 40;
  const irrigationNeeded = rainNext3 < 40;
  const harvestFavorable = rainNext3 < 25;
  const tillageFavorable = currentRainProb < 60;

  const dayLabel = (dateStr: string, idx: number) =>
    idx === 0 ? 'Today' : idx === 1 ? 'Tomorrow' : new Date(dateStr).toLocaleDateString('en-IN', { weekday: 'short' });

  return (
    <div className='appContainer weatherAppContainer'>
      <div className='pageWrapper'>
        {/* Top App Header */}
        <header className='weatherHeader'>
          <div className='weatherHeaderContent'>
            <button className='weatherBackButton' onClick={handleBack} title='Go back'>
              ←
            </button>
            <div className='weatherHeaderTitleGroup'>
              <div className='headerSubBadge'>AGRI-METEOROLOGY SUITE</div>
              <h1 className='weatherTitle'>Weather & Farm Advisory</h1>
            </div>
            <button
              className={`weatherRefreshButton ${isRefreshing ? 'refreshSpin' : ''}`}
              onClick={handleManualRefresh}
              title='Refresh live weather'
              aria-label='Refresh live weather'
            >
              🔄
            </button>
          </div>

          {/* Location Selector Bar */}
          <div className='weatherLocationBar' onClick={() => setShowLocationModal(true)}>
            <div className='locationBarLeft'>
              <span className='locationPinIcon'>📍</span>
              <div className='locationInfoText'>
                <span className='locationBarName'>
                  {weatherData?.location || (loading ? 'Detecting location…' : 'Choose a location')}
                </span>
                {lastUpdated && (
                  <span className='locationUpdatedSub'>
                    {weatherData?.locationSource === 'profile' ? 'Your registered district' : 'Live location'} · Updated {lastUpdated}
                  </span>
                )}
              </div>
            </div>
            <button type='button' className='locationChangeAction'>
              Change ▾
            </button>
          </div>
        </header>

        <main className='weatherMainContent'>
          <div className='weatherContentWrapper'>
            {/* Loading indicator bar */}
            {loading && (
              <div className='weatherLoadingBanner'>
                <span className='loadingPulseDot'></span>
                <span>Fetching live weather…</span>
              </div>
            )}

            {error && (
              <div className='fa-alert error' style={{ marginBottom: 16 }}>
                <span>⚠️</span>
                <div style={{ flex: 1 }}>{error}</div>
                <button type='button' className='fa-btn fa-btn-sm fa-btn-outline' onClick={() => fetchWeather(target)}>
                  Retry
                </button>
              </div>
            )}

            {weatherData && (<>
            {/* Hero Current Weather Card */}
            <div className={`heroWeatherCard ${currentCondition.bgClass}`}>
              <div className='heroCardGlow'></div>

              {/* Card Top: Condition, Date & Temp High/Low */}
              <div className='heroCardTopRow'>
                <div className='heroConditionPill'>
                  <span className='heroConditionIcon'>{currentCondition.icon}</span>
                  <div className='heroConditionTextWrap'>
                    <span className='heroConditionBadge'>{currentCondition.text}</span>
                    <span className='heroDateLabel'>
                      {new Date().toLocaleDateString('en-IN', {
                        weekday: 'short',
                        month: 'short',
                        day: 'numeric'
                      })}
                    </span>
                  </div>
                </div>

                <div className='heroHighLowBadge'>
                  <span className='tempHigh'>↑ {maxTempToday}°</span>
                  <span className='tempDivider'>/</span>
                  <span className='tempLow'>↓ {minTempToday}°</span>
                </div>
              </div>

              {/* Card Middle: Primary Temperature Display */}
              <div className='heroTempRow'>
                <div className='heroTempNumberWrap'>
                  <span className='heroTempNum'>{currentTemp}</span>
                  <span className='heroTempUnit'>°C</span>
                </div>
                <div className='heroSuitabilityChip'>
                  <span className='chipIcon'>
                    {sprayingSafe && harvestFavorable ? '✅' : 'ℹ️'}
                  </span>
                  <span className='chipText'>
                    {feelsLike !== undefined ? `Feels like ${Math.round(feelsLike)}° · ` : ''}
                    {currentCondition.tag}
                  </span>
                </div>
              </div>

              {/* Card Bottom: 4 Key Agro Metrics Grid */}
              <div className='agroMetricsGrid'>
                <div className='metricCard'>
                  <div className='metricIconWrap'>💧</div>
                  <div className='metricData'>
                    <span className='metricLabel'>Humidity</span>
                    <span className='metricValue'>{currentHumidity}%</span>
                    <span className={`metricStatusTag ${currentHumidity > 70 ? 'tagWarning' : 'tagSafe'}`}>
                      {currentHumidity > 70 ? 'High' : 'Optimal'}
                    </span>
                  </div>
                </div>

                <div className='metricCard'>
                  <div className='metricIconWrap'>💨</div>
                  <div className='metricData'>
                    <span className='metricLabel'>Wind Speed</span>
                    <span className='metricValue'>{currentWind} km/h</span>
                    <span className={`metricStatusTag ${currentWind > 18 ? 'tagWarning' : 'tagSafe'}`}>
                      {currentWind > 18 ? 'Drift Alert' : 'Gentle'}
                    </span>
                  </div>
                </div>

                <div className='metricCard'>
                  <div className='metricIconWrap'>🌧️</div>
                  <div className='metricData'>
                    <span className='metricLabel'>Rain Chance</span>
                    <span className='metricValue'>{currentRainProb}%</span>
                    <span className={`metricStatusTag ${currentRainProb > 40 ? 'tagWarning' : 'tagSafe'}`}>
                      {currentRainProb > 40 ? 'Rain Likely' : 'Dry Sky'}
                    </span>
                  </div>
                </div>

                <div className='metricCard'>
                  <div className='metricIconWrap'>🌡️</div>
                  <div className='metricData'>
                    <span className='metricLabel'>Daily Range</span>
                    <span className='metricValue'>{maxTempToday}° / {minTempToday}°</span>
                    <span className='metricStatusTag tagInfo'>
                      Spread {maxTempToday - minTempToday}°C
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Segmented Navigation Tabs */}
            <div className='weatherNavTabs'>
              <button
                type='button'
                className={`weatherTabBtn ${activeTab === 'overview' ? 'tabBtnActive' : ''}`}
                onClick={() => setActiveTab('overview')}
              >
                <span className='tabBtnIcon'>🚜</span>
                <span className='tabBtnLabel'>Farm Operations</span>
              </button>
              <button
                type='button'
                className={`weatherTabBtn ${activeTab === 'forecast' ? 'tabBtnActive' : ''}`}
                onClick={() => setActiveTab('forecast')}
              >
                <span className='tabBtnIcon'>📅</span>
                <span className='tabBtnLabel'>7-Day Forecast</span>
              </button>
              <button
                type='button'
                className={`weatherTabBtn ${activeTab === 'advisory' ? 'tabBtnActive' : ''}`}
                onClick={() => setActiveTab('advisory')}
              >
                <span className='tabBtnIcon'>🌾</span>
                <span className='tabBtnLabel'>Crop Advisory</span>
              </button>
            </div>

            {/* TAB 1: FIELD OPERATIONS & OVERVIEW */}
            {activeTab === 'overview' && (
              <div className='tabSection tabOverview'>
                {/* Feasibility Evaluation Card */}
                <div className='operationsCard'>
                  <div className='sectionHeader'>
                    <div className='sectionTitleWrap'>
                      <h3 className='sectionTitle'>🌱 Field Operation Feasibility</h3>
                      <p className='sectionSubtitle'>Real-time agricultural action index based on atmospheric parameters</p>
                    </div>
                    <span className='sectionBadge'>Live Index</span>
                  </div>

                  <div className='feasibilityGrid'>
                    {/* Operation 1: Spraying */}
                    <div className={`feasibilityItem ${sprayingSafe ? 'itemSafe' : 'itemCaution'}`}>
                      <div className='feasibilityTop'>
                        <div className='feasibilityTitleRow'>
                          <span className='feasibilityIcon'>🚿</span>
                          <div>
                            <h4 className='feasibilityTitle'>Chemical & Foliar Spraying</h4>
                            <span className='feasibilityParamText'>
                              Wind: {currentWind} km/h (Limit: 18) • Rain: {currentRainProb}% (Limit: 40%)
                            </span>
                          </div>
                        </div>
                        <span className={`statusTag ${sprayingSafe ? 'tagGreen' : 'tagAmber'}`}>
                          {sprayingSafe ? 'Safe Window' : 'Exercise Caution'}
                        </span>
                      </div>
                      <p className='feasibilityDesc'>
                        {sprayingSafe
                          ? 'Wind velocity is well within safe thresholds with negligible wash-off probability. Ideal for pesticide, fungicide, and micronutrient foliar application.'
                          : 'Wind drift or precipitation risk detected. Postpone chemical applications to prevent chemical loss and off-target drift.'}
                      </p>
                    </div>

                    {/* Operation 2: Irrigation */}
                    <div className={`feasibilityItem ${irrigationNeeded ? 'itemSafe' : 'itemInfo'}`}>
                      <div className='feasibilityTop'>
                        <div className='feasibilityTitleRow'>
                          <span className='feasibilityIcon'>💧</span>
                          <div>
                            <h4 className='feasibilityTitle'>Soil Irrigation</h4>
                            <span className='feasibilityParamText'>
                              Rain (next 3 days): up to {rainNext3}% • Humidity: {currentHumidity}%
                            </span>
                          </div>
                        </div>
                        <span className={`statusTag ${irrigationNeeded ? 'tagBlue' : 'tagAmber'}`}>
                          {irrigationNeeded ? 'Hydrate Crop' : 'Withhold Water'}
                        </span>
                      </div>
                      <p className='feasibilityDesc'>
                        {irrigationNeeded
                          ? 'Dry conditions prevailing. Schedule drip or furrow irrigation during morning or twilight hours to reduce evaporation.'
                          : 'Natural rainfall anticipated. Delay artificial irrigation cycles to prevent waterlogging and root asphyxiation.'}
                      </p>
                    </div>

                    {/* Operation 3: Tillage & Inter-cultivation */}
                    <div className={`feasibilityItem ${tillageFavorable ? 'itemSafe' : 'itemCaution'}`}>
                      <div className='feasibilityTop'>
                        <div className='feasibilityTitleRow'>
                          <span className='feasibilityIcon'>🚜</span>
                          <div>
                            <h4 className='feasibilityTitle'>Tillage & Land Prep</h4>
                            <span className='feasibilityParamText'>
                              Tractor movement feasibility: {tillageFavorable ? 'High' : 'Restricted'}
                            </span>
                          </div>
                        </div>
                        <span className={`statusTag ${tillageFavorable ? 'tagGreen' : 'tagAmber'}`}>
                          {tillageFavorable ? 'Favorable Window' : 'Restricted'}
                        </span>
                      </div>
                      <p className='feasibilityDesc'>
                        {tillageFavorable
                          ? 'Ground firmness and soil moisture are balanced for tractor tilling, bed formation, and weeding.'
                          : 'Excess moisture may lead to soil compaction and tractor wheel slippage. Allow topsoil to dry.'}
                      </p>
                    </div>

                    {/* Operation 4: Harvesting & Sun Drying */}
                    <div className={`feasibilityItem ${harvestFavorable ? 'itemSafe' : 'itemCaution'}`}>
                      <div className='feasibilityTop'>
                        <div className='feasibilityTitleRow'>
                          <span className='feasibilityIcon'>🌾</span>
                          <div>
                            <h4 className='feasibilityTitle'>Harvesting & Threshing</h4>
                            <span className='feasibilityParamText'>
                              Rain (next 3 days): up to {rainNext3}%{uvToday !== undefined ? ` • UV index ${Math.round(uvToday)}` : ''}
                            </span>
                          </div>
                        </div>
                        <span className={`statusTag ${harvestFavorable ? 'tagGreen' : 'tagAmber'}`}>
                          {harvestFavorable ? 'Recommended' : 'Wait for Clear Sky'}
                        </span>
                      </div>
                      <p className='feasibilityDesc'>
                        {harvestFavorable
                          ? 'Bright dry conditions provide an optimal window for swift grain harvesting, threshing, and sun-drying in open yards.'
                          : 'Possibility of dampness. Keep tarpaulins on standby to shield harvested produce from moisture.'}
                      </p>
                    </div>
                  </div>
                </div>

                {/* 3-Day Outlook Summary */}
                <div className='quickOutlookCard'>
                  <div className='sectionHeader'>
                    <div className='sectionTitleWrap'>
                      <h3 className='sectionTitle'>🌤️ 3-Day Outlook Summary</h3>
                      <p className='sectionSubtitle'>Short-term weather projection for planning farm activities</p>
                    </div>
                    <button
                      type='button'
                      className='viewMoreLink'
                      onClick={() => setActiveTab('forecast')}
                    >
                      View Full 7-Day →
                    </button>
                  </div>

                  <div className='miniForecastList'>
                    {weatherData?.daily?.time?.slice(0, 3).map((dateStr, idx) => {
                      const dayName = dayLabel(dateStr, idx);
                      const rainChance = weatherData.daily.precipitation_probability_max[idx] ?? 0;
                      const maxT = Math.round(weatherData.daily.temperature_2m_max[idx]);
                      const minT = Math.round(weatherData.daily.temperature_2m_min[idx]);
                      const cond = weatherInfo(weatherData.daily.weathercode[idx]);

                      return (
                        <div key={dateStr} className={`miniForecastRow ${idx === 0 ? 'miniRowToday' : ''}`}>
                          <div className='miniDayCol'>
                            <span className='miniDayName'>{dayName}</span>
                            <span className='miniDateSub'>
                              {new Date(dateStr).toLocaleDateString('en-IN', { month: 'short', day: 'numeric' })}
                            </span>
                          </div>
                          <div className='miniConditionCol'>
                            <span className='miniCondIcon'>{cond.icon}</span>
                            <span className='miniCondText'>{cond.text}</span>
                          </div>
                          <div className='miniRainCol'>
                            <span className='rainDropIcon'>💧</span>
                            <span className='rainPercent'>{rainChance}%</span>
                          </div>
                          <div className='miniTempCol'>
                            <span className='miniMaxTemp'>{maxT}°</span>
                            <span className='miniTempSep'>/</span>
                            <span className='miniMinTemp'>{minT}°</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {/* TAB 2: 7-DAY EXTENDED FORECAST */}
            {activeTab === 'forecast' && (
              <div className='tabSection tabForecast'>
                <div className='sectionHeader'>
                  <div className='sectionTitleWrap'>
                    <h3 className='sectionTitle'>📅 7-Day Agricultural Forecast</h3>
                    <p className='sectionSubtitle'>Detailed day-by-day meteorological breakdown for crop planning</p>
                  </div>
                  <span className='sectionBadge'>Weekly Model</span>
                </div>

                <div className='forecastCardList'>
                  {weatherData?.daily?.time?.slice(0, 7).map((dateStr, idx) => {
                    const dateObj = new Date(dateStr);
                    const isToday = idx === 0;
                    const thisDay = dayLabel(dateStr, idx);
                    const fullDate = dateObj.toLocaleDateString('en-IN', {
                      month: 'short',
                      day: 'numeric'
                    });

                    const rainP = weatherData.daily.precipitation_probability_max[idx] ?? 0;
                    const rainMm = weatherData.daily.precipitation_sum[idx] ?? 0;
                    const maxT = Math.round(weatherData.daily.temperature_2m_max[idx]);
                    const minT = Math.round(weatherData.daily.temperature_2m_min[idx]);
                    const windSpeedDay = Math.round(weatherData.daily.windspeed_10m_max[idx]);
                    const condInfo = weatherInfo(weatherData.daily.weathercode[idx]);

                    return (
                      <div key={dateStr} className={`detailedForecastCard ${isToday ? 'forecastCardToday' : ''}`}>
                        {/* Card Header Row */}
                        <div className='forecastCardHeader'>
                          <div className='forecastDayGroup'>
                            <span className='forecastDayTitle'>{thisDay}</span>
                            <span className='forecastDateSub'>{fullDate}</span>
                            {isToday && <span className='todayPill'>Current</span>}
                          </div>
                          <div className='forecastCondBadge'>
                            <span className='forecastCondIcon'>{condInfo.icon}</span>
                            <span className='forecastCondText'>{condInfo.text}</span>
                          </div>
                        </div>

                        {/* Card Metrics Grid */}
                        <div className='forecastDetailsGrid'>
                          {/* Metric 1: Rain Chance */}
                          <div className='forecastDetailBlock'>
                            <span className='detailBlockLabel'>Rain Risk</span>
                            <div className='rainRiskBarContainer'>
                              <div
                                className='rainRiskBarFill'
                                style={{ width: `${Math.min(Math.max(rainP, 6), 100)}%` }}
                              ></div>
                            </div>
                            <span className='detailBlockVal'>💧 {rainP}%{rainMm > 0 ? ` · ${rainMm} mm` : ''}</span>
                          </div>

                          {/* Metric 2: Wind Speed */}
                          <div className='forecastDetailBlock'>
                            <span className='detailBlockLabel'>Wind Velocity</span>
                            <span className='detailBlockVal'>💨 {windSpeedDay} km/h</span>
                            <span className='detailBlockSub'>
                              {windSpeedDay < 18 ? 'Safe for Spray' : 'High Breeze'}
                            </span>
                          </div>

                          {/* Metric 3: Temp Range */}
                          <div className='forecastDetailBlock tempSpanBlock'>
                            <span className='detailBlockLabel'>Temperature</span>
                            <div className='tempSpanRow'>
                              <span className='tempSpanMax'>{maxT}°C</span>
                              <span className='tempSpanSlash'>/</span>
                              <span className='tempSpanMin'>{minT}°C</span>
                            </div>
                            <span className='detailBlockSub'>
                              Spread {maxT - minT}°C
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* TAB 3: CROP ADVISORY & METEOROLOGICAL ALERTS */}
            {activeTab === 'advisory' && (
              <div className='tabSection tabAdvisory'>
                {/* Meteorological Alerts Banner */}
                {weatherData?.alerts && weatherData.alerts.length > 0 && (
                  <div className='alertsSection'>
                    <div className='sectionHeader'>
                      <div className='sectionTitleWrap'>
                        <h3 className='sectionTitle'>⚠️ Active Weather Alerts</h3>
                        <p className='sectionSubtitle'>Critical warnings affecting agricultural safety and equipment</p>
                      </div>
                    </div>

                    <div className='alertsContainer'>
                      {weatherData.alerts.map((alert, i) => (
                        <div key={i} className={`weatherAlertCard alert-${alert.type || 'advisory'}`}>
                          <div className='alertCardIcon'>
                            {alert.type === 'warning' ? '🚨' : '📢'}
                          </div>
                          <div className='alertCardBody'>
                            <h4 className='alertCardTitle'>{alert.title}</h4>
                            <p className='alertCardDesc'>{alert.description}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Practical Agronomist Guidance */}
                <div className='advisoryCardsList'>
                  <div className='sectionHeader'>
                    <div className='sectionTitleWrap'>
                      <h3 className='sectionTitle'>🌿 Agronomist Field Recommendations</h3>
                      <p className='sectionSubtitle'>Scientific agronomy best practices tailored for current weather</p>
                    </div>
                  </div>

                  {weatherData?.advice?.map((adv, idx) => (
                    <div key={idx} className={`guidanceCard ${idx === 0 ? 'guidanceHighlight' : ''}`}>
                      <div className='guidanceIcon'>
                        {adv.category === 'Irrigation' ? '💧' : adv.category === 'Spraying' ? '🚿' : adv.category === 'Heat' ? '🌡️' : adv.category === 'Harvest' ? '🌾' : '🌱'}
                      </div>
                      <div className='guidanceContent'>
                        <span className='guidanceTag'>{adv.category || `Advisory #${idx + 1}`}</span>
                        <p className='guidanceText'>{adv.text}</p>
                      </div>
                    </div>
                  ))}

                  {weatherData && weatherData.alerts.length === 0 && (
                    <div className='guidanceCard'>
                      <div className='guidanceIcon'>✅</div>
                      <div className='guidanceContent'>
                        <span className='guidanceTag'>No weather warnings</span>
                        <p className='guidanceText'>No heavy rain, strong wind, heat or frost expected in the next 3 days.</p>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}
            </>)}
          </div>
        </main>

        <Footer />
      </div>

      {/* District Preset Selection Modal */}
      {showLocationModal && (
        <div className='locationModalOverlay' onClick={closeModal}>
          <div className='locationModalCard' onClick={(e) => e.stopPropagation()}>
            <div className='modalHeader'>
              <div>
                <h3 className='modalTitle'>Choose location</h3>
                <p className='modalSubtitle'>Get the forecast for your field or any district</p>
              </div>
              <button
                type='button'
                className='modalCloseBtn'
                onClick={closeModal}
                title='Close dialog'
              >
                ✕
              </button>
            </div>

            <button type='button' className='gpsLocationBtn' onClick={handleUseGPS}>
              <span className='gpsIcon'>🧭</span>
              <div className='gpsTextGroup'>
                <span className='gpsTitle'>Use my current location</span>
                <span className='gpsSubtitle'>Uses your device GPS</span>
              </div>
            </button>

            <button type='button' className='presetItemBtn' onClick={handleUseProfile} style={{ marginTop: 10 }}>
              <span className='presetPin'>🏡</span>
              <div className='presetTextWrap'>
                <span className='presetName'>My registered district</span>
                <span className='presetState'>From your profile</span>
              </div>
            </button>

            <div className='presetSearchWrapper'>
              <span className='searchIcon'>🔍</span>
              <input
                type='text'
                className='presetSearchInput'
                placeholder='Search any town or district (e.g. Karnal)'
                value={searchDistrict}
                onChange={(e) => setSearchDistrict(e.target.value)}
                autoFocus
              />
              {searchDistrict && (
                <button type='button' className='clearSearchBtn' onClick={() => setSearchDistrict('')}>
                  ✕
                </button>
              )}
            </div>

            <div className='presetsList'>
              {searching && <div className='noPresetsFound'><p>Searching…</p></div>}
              {!searching &&
                places.map((place) => (
                  <button
                    key={`${place.lat},${place.lon}`}
                    type='button'
                    className='presetItemBtn'
                    onClick={() => handleSelectPlace(place)}
                  >
                    <span className='presetPin'>📍</span>
                    <div className='presetTextWrap'>
                      <span className='presetName'>{place.name}</span>
                      <span className='presetState'>{[place.district !== place.name ? place.district : '', place.state].filter(Boolean).join(', ')}</span>
                    </div>
                  </button>
                ))}
              {!searching && searchDistrict.trim().length >= 2 && places.length === 0 && (
                <div className='noPresetsFound'>
                  <p>No places found for "{searchDistrict}".</p>
                </div>
              )}
              {searchDistrict.trim().length < 2 && (
                <div className='noPresetsFound'>
                  <p>Type at least 2 letters to search.</p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default WeatherForecast;