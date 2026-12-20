const limits = {
  'PM2.5': [0,30,60,90,120,250,500],
  PM10: [0,50,100,250,350,430,500],
  NO2: [0,40,80,180,280,400,500],
  SO2: [0,40,80,380,800,1600,2000],
  CO: [0,1,2,10,17,34,50],
  O3: [0,50,100,168,208,748,1000],
};
const bands = [
  [0,50,'Good'], [51,100,'Satisfactory'], [101,200,'Moderate'],
  [201,300,'Poor'], [301,400,'Very Poor'], [401,500,'Severe'],
] as const;

export function averagingHours(name:string) {
  return name === 'CO' || name === 'O3' ? 8 : 24;
}

export function massUnit(unit?:string) {
  const normalized=typeof unit==='string' ? unit.trim().replace(/[\u03bc\u00b5]/g,'u').replace('\u00b3','3') : '';
  if (normalized==='ug/m3') return 'µg/m³';
  if (normalized==='mg/m3') return 'mg/m³';
  return null;
}

// Concentrations are in micrograms/m3 except CO in mg/m3. Shared endpoints belong to the lower band.
export function subIndex(name:string, value:number) {
  if (!Object.hasOwn(limits,name) || !Number.isFinite(value) || value < 0) return null;
  const edges = limits[name as keyof typeof limits];
  const i = bands.findIndex((_,index) => value <= edges[index+1]);
  if (i < 0) return null;
  const [low,high] = bands[i];
  return Math.round(low + (value-edges[i]) * (high-low) / (edges[i+1]-edges[i]));
}

export function aqiBand(index:number | null) {
  return index === null ? null : bands.find(([,high]) => index <= high)?.[2] ?? null;
}

export function composite<T extends {name:string; value:number; hours?:number; unit?:string}>(rows:T[]) {
  const pollutants = rows.map(row => {
    const unit = row.name === 'CO' ? 'mg/m³' : 'µg/m³';
    const requiredHours = averagingHours(row.name);
    const hours = row.hours ?? 0;
    const covered = Number.isInteger(hours) && hours >= (requiredHours === 8 ? 6 : 16) && hours <= requiredHours;
    const index = covered && massUnit(row.unit) === unit ? subIndex(row.name,row.value) : null;
    return {...row,subIndex:index,band:aqiBand(index)};
  });
  let aqi:number|null = null;
  let dominant:string|null = null;
  for (const p of pollutants) {
    if (p.subIndex !== null && (aqi === null || p.subIndex > aqi)) {
      aqi = p.subIndex;
      dominant = p.name;
    }
  }
  return {aqi,band:aqiBand(aqi) ?? 'AQI unavailable',dominant,pollutants};
}
