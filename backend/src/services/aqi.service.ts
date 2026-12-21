// CPCB / NCAP National Air Quality Index (NAQI) Calculator
// Breakpoints strictly match docs/architecture.md

interface Breakpoint {
  bpLo: number;
  bpHi: number;
  iLo: number;
  iHi: number;
}

const PM25_BP: Breakpoint[] = [
  { bpLo: 0, bpHi: 30, iLo: 0, iHi: 50 },
  { bpLo: 30, bpHi: 60, iLo: 51, iHi: 100 },
  { bpLo: 60, bpHi: 90, iLo: 101, iHi: 200 },
  { bpLo: 90, bpHi: 120, iLo: 201, iHi: 300 },
  { bpLo: 120, bpHi: 250, iLo: 301, iHi: 400 },
  { bpLo: 250, bpHi: 500, iLo: 401, iHi: 500 },
];

const PM10_BP: Breakpoint[] = [
  { bpLo: 0, bpHi: 50, iLo: 0, iHi: 50 },
  { bpLo: 50, bpHi: 100, iLo: 51, iHi: 100 },
  { bpLo: 100, bpHi: 250, iLo: 101, iHi: 200 },
  { bpLo: 250, bpHi: 350, iLo: 201, iHi: 300 },
  { bpLo: 350, bpHi: 430, iLo: 301, iHi: 400 },
  { bpLo: 430, bpHi: 600, iLo: 401, iHi: 500 },
];

const CO_BP: Breakpoint[] = [
  { bpLo: 0.0, bpHi: 1.0, iLo: 0, iHi: 50 },
  { bpLo: 1.0, bpHi: 2.0, iLo: 51, iHi: 100 },
  { bpLo: 2.0, bpHi: 10.0, iLo: 101, iHi: 200 },
  { bpLo: 10.0, bpHi: 17.0, iLo: 201, iHi: 300 },
  { bpLo: 17.0, bpHi: 34.0, iLo: 301, iHi: 400 },
  { bpLo: 34.0, bpHi: 50.0, iLo: 401, iHi: 500 },
];

export interface AqiResult {
  aqi: number;
  category: string;
  color: string;
  dominantPollutant: 'pm25' | 'pm10' | 'co';
  subIndices: {
    pm25: number;
    pm10: number;
    co: number;
  };
  co2Advisory: string;
}

function calcSubIndex(conc: number, table: Breakpoint[]): number {
  if (!Number.isFinite(conc) || conc < 0) return 0;
  for (const bp of table) {
    if (conc <= bp.bpHi) {
      const span = bp.bpHi - bp.bpLo;
      if (span <= 0) return bp.iHi;
      const val = ((bp.iHi - bp.iLo) / span) * (conc - bp.bpLo) + bp.iLo;
      return Math.max(0, Math.min(500, Math.round(val)));
    }
  }
  return 500;
}

export function getAqiCategory(aqi: number): { category: string; color: string } {
  if (aqi <= 50) return { category: 'Good', color: '#00B050' };
  if (aqi <= 100) return { category: 'Satisfactory', color: '#92D050' };
  if (aqi <= 200) return { category: 'Moderately Polluted', color: '#FFFF00' };
  if (aqi <= 300) return { category: 'Poor', color: '#FF9900' };
  if (aqi <= 400) return { category: 'Very Poor', color: '#FF0000' };
  return { category: 'Severe', color: '#C00000' };
}

export function getCo2Advisory(co2Ppm: number): string {
  if (co2Ppm < 600) return 'Good';
  if (co2Ppm <= 800) return 'Satisfactory';
  if (co2Ppm <= 1000) return 'Moderate';
  if (co2Ppm <= 1500) return 'Poor';
  if (co2Ppm <= 2000) return 'Very Poor';
  return 'Severe';
}

export function calculateCpcbAqi(pm25: number, pm10: number, coMgM3: number, co2Ppm = 420): AqiResult {
  const iPm25 = calcSubIndex(pm25, PM25_BP);
  const iPm10 = calcSubIndex(pm10, PM10_BP);
  const iCo = calcSubIndex(coMgM3, CO_BP);

  let dominantPollutant: 'pm25' | 'pm10' | 'co' = 'pm25';
  let aqi = iPm25;
  if (iPm10 > aqi) {
    aqi = iPm10;
    dominantPollutant = 'pm10';
  }
  if (iCo > aqi) {
    aqi = iCo;
    dominantPollutant = 'co';
  }
  const { category, color } = getAqiCategory(aqi);

  return {
    aqi,
    category,
    color,
    dominantPollutant,
    subIndices: { pm25: iPm25, pm10: iPm10, co: iCo },
    co2Advisory: getCo2Advisory(co2Ppm),
  };
}
