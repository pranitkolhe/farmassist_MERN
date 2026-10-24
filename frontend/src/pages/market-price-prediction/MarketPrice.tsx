import React, { useEffect, useMemo, useState } from 'react';
import { useIonRouter } from '@ionic/react';
import './MarketPrice.css';
import Footer from '../../components/Footer';
import API, { apiError } from '../../services/api';

interface TrendPoint {
  date: string;
  price: number;
  markets: number;
}

interface Mandi {
  name: string;
  district: string;
  state: string;
  price: number;
  minPrice: number;
  maxPrice: number;
  variety?: string;
  date: string;
  isLocal: boolean;
  isBest: boolean;
}

interface MarketData {
  crop: string;
  source: 'live' | 'estimate';
  message?: string;
  scopeLabel?: string | null;
  price: number;
  change: number | null;
  changeBasis?: string | null;
  minPrice: number | null;
  maxPrice: number | null;
  latestDate: string | null;
  trend: TrendPoint[];
  mandis: Mandi[];
  productionCost: number;
  msp?: number | null;
  expectedQuintals: number | null;
  myAcres: number;
  advisory: string[];
}

const QUICK_CROPS = ['Wheat', 'Rice', 'Soybean', 'Cotton', 'Onion', 'Tomato', 'Potato', 'Maize'];
const inr = (n: number) => '₹' + Math.round(n).toLocaleString('en-IN');

/** Responsive SVG line chart of daily average modal price */
const TrendChart: React.FC<{ points: TrendPoint[] }> = ({ points }) => {
  const W = 640;
  const H = 240;
  const PAD = { l: 8, r: 8, t: 36, b: 38 };
  const prices = points.map((p) => p.price);
  const min = Math.min(...prices);
  const max = Math.max(...prices);
  const span = Math.max(max - min, max * 0.02, 1);
  const x = (i: number) => PAD.l + (i * (W - PAD.l - PAD.r)) / Math.max(points.length - 1, 1);
  const y = (v: number) => PAD.t + (1 - (v - min) / span) * (H - PAD.t - PAD.b);
  const line = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.price).toFixed(1)}`).join(' ');
  const area = `${line} L${x(points.length - 1)},${H - PAD.b} L${x(0)},${H - PAD.b} Z`;
  const labelEvery = Math.ceil(points.length / 6);
  const maxIdx = prices.indexOf(max);
  const minIdx = prices.indexOf(min);

  return (
    <svg className='mkTrendSvg' viewBox={`0 0 ${W} ${H}`} role='img' aria-label='Price trend chart'>
      <defs>
        <linearGradient id='mkArea' x1='0' y1='0' x2='0' y2='1'>
          <stop offset='0%' stopColor='#16A34A' stopOpacity='0.28' />
          <stop offset='100%' stopColor='#16A34A' stopOpacity='0' />
        </linearGradient>
      </defs>
      <path d={area} fill='url(#mkArea)' />
      <path d={line} fill='none' stroke='#16A34A' strokeWidth='3' strokeLinejoin='round' strokeLinecap='round' />
      {points.map((p, i) => (
        <g key={p.date}>
          <circle cx={x(i)} cy={y(p.price)} r={i === points.length - 1 ? 5.5 : 3.5} fill='#fff' stroke='#16A34A' strokeWidth='2.5'>
            <title>{`${p.date}: ${inr(p.price)} (${p.markets} mandis)`}</title>
          </circle>
          {(i % labelEvery === 0 || i === points.length - 1) && (
            <text x={x(i)} y={H - 8} textAnchor={i === 0 ? 'start' : i === points.length - 1 ? 'end' : 'middle'} className='mkAxisLabel'>
              {p.date}
            </text>
          )}
          {(i === maxIdx || i === minIdx || i === points.length - 1) && (
            <text
              x={x(i)}
              y={y(p.price) - 10}
              textAnchor={i === 0 ? 'start' : i === points.length - 1 ? 'end' : 'middle'}
              className='mkValueLabel'
            >
              {inr(p.price)}
            </text>
          )}
        </g>
      ))}
    </svg>
  );
};

const MarketPrices: React.FC = () => {
  const router = useIonRouter();
  const [cropList, setCropList] = useState<string[]>([]);
  const [myCrops, setMyCrops] = useState<string[]>([]);
  const [selectedCrop, setSelectedCrop] = useState<string>('');
  const [marketData, setMarketData] = useState<MarketData | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState('');
  const [quantity, setQuantity] = useState<number>(30);
  const [showAllMandis, setShowAllMandis] = useState(false);

  useEffect(() => {
    API.get<{ crops: string[]; myCrops: string[] }>('/market/crops')
      .then((res) => {
        setCropList(res.data.crops);
        setMyCrops(res.data.myCrops);
        setSelectedCrop(res.data.myCrops[0] || 'Wheat');
      })
      .catch(() => {
        setCropList(QUICK_CROPS);
        setSelectedCrop('Wheat');
      });
  }, []);

  useEffect(() => {
    if (!selectedCrop) return;
    let cancelled = false;
    (async () => {
      try {
        setLoading(true);
        setError('');
        setShowAllMandis(false);
        const res = await API.get<MarketData>('/market', { params: { crop: selectedCrop }, timeout: 60000 });
        if (cancelled) return;
        setMarketData(res.data);
        setQuantity(res.data.expectedQuintals || 30);
      } catch (err) {
        if (!cancelled) {
          setMarketData(null);
          setError(apiError(err, 'Could not load market prices'));
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [selectedCrop]);

  const chips = useMemo(() => [...new Set([...myCrops, ...QUICK_CROPS])].filter((c) => cropList.includes(c)), [myCrops, cropList]);

  const productionCost = marketData?.productionCost || 0;
  const sellingPrice = marketData?.price || 0;
  const profitPerQuintal = sellingPrice - productionCost;
  const totalCost = productionCost * quantity;
  const revenue = sellingPrice * quantity;
  const totalProfit = revenue - totalCost;
  const margin = totalCost > 0 ? ((totalProfit / totalCost) * 100).toFixed(1) : '0';
  const mandis = showAllMandis ? marketData?.mandis || [] : (marketData?.mandis || []).slice(0, 6);

  return (
    <div className='appContainer marketAppContainer'>
      <div className='pageWrapper'>
        <header className='marketHeader'>
          <div className='marketHeaderContent'>
            <button className='backButton' onClick={() => router.push('/home', 'back')} title='Go back'>
              ←
            </button>
            <div className='marketHeaderTitleGroup'>
              <h1 className='marketTitle'>Mandi Market Rates</h1>
              <span className='marketSubtitle'>Live APMC prices from Agmarknet (data.gov.in)</span>
            </div>
          </div>
        </header>

        <main className='mainContent'>
          <div className='contentWrapper'>
            <div className='cropSelectionSection'>
              <div className='cropSelectionHeader'>
                <span className='cropSelectionIcon'>🌾</span>
                <div>
                  <label className='cropLabel' htmlFor='mkCrop'>Select commodity</label>
                  <p className='cropSubLabel'>{myCrops.length ? 'Your crops are listed first' : 'Choose a crop to see current mandi prices'}</p>
                </div>
              </div>

              <select
                id='mkCrop'
                value={selectedCrop}
                onChange={(e) => setSelectedCrop(e.target.value)}
                className='cropSelect'
              >
                {myCrops.length > 0 && (
                  <optgroup label='My crops'>
                    {myCrops.map((c) => (
                      <option key={`my-${c}`} value={c}>{c}</option>
                    ))}
                  </optgroup>
                )}
                <optgroup label='All commodities'>
                  {cropList.filter((c) => !myCrops.includes(c)).map((crop) => (
                    <option key={crop} value={crop}>{crop}</option>
                  ))}
                </optgroup>
              </select>

              <div className='quickCropChips'>
                {chips.map((crop) => (
                  <button
                    key={crop}
                    type='button'
                    className={`cropChip ${selectedCrop === crop ? 'cropChipActive' : ''}`}
                    onClick={() => setSelectedCrop(crop)}
                  >
                    {myCrops.includes(crop) ? '🌱 ' : ''}
                    {crop}
                  </button>
                ))}
              </div>
            </div>

            {loading && (
              <div className='loadingContainer'>
                <div className='loadingSpinner'></div>
                <p className='loadingText'>Fetching latest mandi arrivals for {selectedCrop}…</p>
                <p className='loadingHint'>Government data can take a few seconds</p>
              </div>
            )}

            {!loading && error && (
              <div className='fa-alert error'>
                <span>⚠️</span>
                <div>{error}</div>
              </div>
            )}

            {!loading && marketData && (
              <>
                {marketData.source === 'estimate' && marketData.message && (
                  <div className='fa-alert warn' style={{ marginBottom: 16 }}>
                    <span>ℹ️</span>
                    <div>{marketData.message}</div>
                  </div>
                )}

                <div className='currentPriceCard'>
                  <div className='priceCardTop'>
                    <div>
                      <div className='priceCardTag'>
                        {marketData.source === 'live' ? `AVG MODAL PRICE · ${marketData.scopeLabel?.toUpperCase() || 'INDIA'}` : 'MSP / BENCHMARK'}
                      </div>
                      <h2 className='priceCardHeader'>{marketData.crop}</h2>
                    </div>
                    {marketData.change !== null && (
                      <div className={`priceChangeBadge ${marketData.change < 0 ? 'down' : ''}`} title={marketData.changeBasis || ''}>
                        {marketData.change >= 0 ? '↗ +' : '↘ '}
                        {marketData.change}%
                      </div>
                    )}
                  </div>

                  <div className='priceCardAmount'>
                    <span className='currencySymbol'>₹</span>
                    <span className='amountNumber'>{marketData.price.toLocaleString('en-IN')}</span>
                    <span className='priceUnit'>/ quintal</span>
                  </div>

                  <div className='priceCardMeta'>
                    {marketData.minPrice !== null && marketData.maxPrice !== null && (
                      <div className='metaPill'>
                        <span className='metaPillLabel'>Range (7 days):</span>
                        <span className='metaPillValue'>
                          {inr(marketData.minPrice)} – {inr(marketData.maxPrice)}
                        </span>
                      </div>
                    )}
                    {marketData.latestDate && (
                      <div className='metaPill'>
                        <span className='metaPillLabel'>Latest arrivals:</span>
                        <span className='metaPillValue'>{marketData.latestDate}</span>
                      </div>
                    )}
                    {marketData.msp && marketData.source === 'live' && (
                      <div className='metaPill'>
                        <span className='metaPillLabel'>MSP:</span>
                        <span className='metaPillValue'>{inr(marketData.msp)}</span>
                      </div>
                    )}
                  </div>
                  {marketData.changeBasis && marketData.change !== null && (
                    <div className='priceChangeNote'>Change {marketData.changeBasis}</div>
                  )}
                </div>

                {marketData.trend.length >= 2 && (
                  <div className='chartSection'>
                    <div className='sectionHeader'>
                      <h3 className='sectionTitle'>📈 Daily price trend</h3>
                      <span className='sectionBadge'>Last {marketData.trend.length} trading days</span>
                    </div>
                    <div className='chartContainer'>
                      <TrendChart points={marketData.trend} />
                      <div className='priceRangeFooter'>
                        <span>Average modal price across reporting mandis</span>
                        <span>₹ per quintal (100 kg)</span>
                      </div>
                    </div>
                  </div>
                )}

                {marketData.mandis.length > 0 && (
                  <div className='mandiSection'>
                    <div className='sectionHeader'>
                      <h3 className='sectionTitle'>📍 Mandi rates</h3>
                      <span className='sectionBadge'>{marketData.mandis.length} mandis</span>
                    </div>

                    <div className='mandiList'>
                      {mandis.map((mandi) => (
                        <div key={`${mandi.name}-${mandi.district}`} className={`mandiCard ${mandi.isBest ? 'mandiCardBest' : ''}`}>
                          <div className='mandiLeft'>
                            <div className='mandiNameRow'>
                              <span className='mandiName'>{mandi.name}</span>
                            </div>
                            <div className='mandiBadges'>
                              {mandi.isBest && <span className='bestPriceBadge'>Top rate</span>}
                              {mandi.isLocal && <span className='localBadge'>Your district</span>}
                            </div>
                            <div className='mandiDetails'>
                              <span>📍 {mandi.district}</span>
                              <span className='mandiDist'>• {mandi.date}</span>
                            </div>
                          </div>

                          <div className='mandiPriceSection'>
                            <span className='mandiPriceValue'>{inr(mandi.price)}</span>
                            <span className='mandiUnit'>
                              {inr(mandi.minPrice)}–{inr(mandi.maxPrice)}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                    {marketData.mandis.length > 6 && (
                      <button type='button' className='showMoreBtn' onClick={() => setShowAllMandis(!showAllMandis)}>
                        {showAllMandis ? 'Show fewer' : `Show all ${marketData.mandis.length} mandis`}
                      </button>
                    )}
                  </div>
                )}

                <div className='profitSection'>
                  <div className='sectionHeader'>
                    <h3 className='sectionTitle'>💰 Profit estimate</h3>
                    <div className='quantitySelector'>
                      <label htmlFor='quantityInput' className='qtyLabel'>Harvest:</label>
                      <input
                        id='quantityInput'
                        type='number'
                        min='1'
                        max='100000'
                        value={quantity}
                        onChange={(e) => setQuantity(Math.max(1, parseInt(e.target.value) || 1))}
                        className='qtyInput'
                      />
                      <span className='qtyUnit'>qtl</span>
                    </div>
                  </div>
                  {marketData.expectedQuintals && (
                    <p className='profitHint'>
                      Pre-filled from your {marketData.myAcres} acres of {marketData.crop} × average yield. Adjust if you expect more or less.
                    </p>
                  )}

                  <div className='profitCard'>
                    <div className='profitGrid'>
                      <div className='profitMetricItem'>
                        <span className='metricLabel'>Est. cost of cultivation</span>
                        <span className='metricVal'>{inr(productionCost)}/qtl</span>
                      </div>
                      <div className='profitMetricItem'>
                        <span className='metricLabel'>Current market rate</span>
                        <span className='metricVal'>{inr(sellingPrice)}/qtl</span>
                      </div>
                    </div>

                    <div className={`profitHighlightBanner ${profitPerQuintal < 0 ? 'loss' : ''}`}>
                      <div>
                        <span className='highlightSub'>Net return per quintal</span>
                        <div className='highlightAmt'>{inr(profitPerQuintal)}</div>
                      </div>
                      <div className='marginBadge'>Margin: {margin}%</div>
                    </div>

                    <div className='calculationSummary'>
                      <div className='summaryRow'>
                        <span className='summaryLabel'>Total cost ({quantity} qtl):</span>
                        <span className='summaryValue'>{inr(totalCost)}</span>
                      </div>
                      <div className='summaryRow'>
                        <span className='summaryLabel'>Gross revenue:</span>
                        <span className='summaryValue'>{inr(revenue)}</span>
                      </div>
                      <div className='summaryRow summaryTotalRow'>
                        <span className='summaryLabel'>Net estimated profit:</span>
                        <span className='summaryValue summaryTotalVal'>{inr(totalProfit)}</span>
                      </div>
                    </div>
                  </div>
                </div>

                {marketData.advisory.length > 0 && (
                  <div className='bestTimeSection'>
                    <div className='bestTimeCard'>
                      <div className='advisoryHeader'>
                        <span className='advisoryIcon'>💡</span>
                        <div>
                          <h4 className='bestTimePeriod'>Selling advice for {marketData.crop}</h4>
                          <p className='bestTimeDescription'>Based on the latest mandi data</p>
                        </div>
                      </div>
                      {marketData.advisory.map((tip, i) => (
                        <div key={i} className='advisoryTip'>
                          📌 {tip}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </main>

        <Footer />
      </div>
    </div>
  );
};

export default MarketPrices;
