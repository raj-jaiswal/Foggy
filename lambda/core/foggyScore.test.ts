import assert from 'node:assert/strict';
import test from 'node:test';
import { composite, subIndex } from './aqi.ts';
import { foggyScore, scoreBand } from './foggyScore.ts';

test('PM2.5 shared endpoints belong to the lower band',()=>{
  assert.deepEqual([0,30,60,90,120,250,500].map(n=>subIndex('PM2.5',n)),[0,50,100,200,300,400,500]);
  assert.equal(subIndex('PM2.5',501),null);
  assert.equal(subIndex('PM2.5',-1),null);
});

test('ozone dominates PM2.5 and changes the clear-weather score from 100 to 82',()=>{
  const result=composite([
    {name:'PM2.5',value:30,unit:'\u00b5g/m\u00b3',hours:24},
    {name:'O3',value:188,unit:'\u00b5g/m\u00b3',hours:8},
    {name:'CO',value:50,unit:'mg/m\u00b3',hours:24},
  ]);
  assert.equal(result.dominant,'O3');
  assert.equal(result.aqi,251);
  assert.equal(result.band,'Poor');
  assert.equal(result.pollutants[2].subIndex,null);
  assert.equal(foggyScore(5000,result.aqi,null).score,82);
});

test('coverage minima and equivalent microgram units are enforced before interpolation',()=>{
  const score=(hours:number,unit:string,name='PM2.5')=>composite([{name,value:30,hours,unit}]).aqi;
  for (const unit of [' \u00b5g/m\u00b3 ', '\u03bcg/m\u00b3', 'ug/m3']) {
    assert.equal(score(15,unit),null);
    assert.equal(score(16,unit),50);
    assert.equal(score(23,unit),50);
    assert.equal(score(5,unit,'O3'),null);
    assert.equal(score(6,unit,'O3'),30);
  }
  assert.equal(score(24,'ppb'),null);
  assert.equal(score(24,''),null);
  assert.equal(score(5,'mg/m3','CO'),null);
  assert.equal(score(6,'mg/m3','CO'),377);
});

test('both endpoints of each display band', () => {
  assert.deepEqual([0,14,15,39,40,64,65,84,85,100].map(scoreBand), [
    'Shut in','Shut in','Heavy','Heavy','Fogged','Fogged','Hazy','Hazy','Clear run','Clear run',
  ]);
});

test('null AQI and wind omit penalties across all visibility bands', () => {
  assert.deepEqual([5000,1000,500,200,50,0].map(m => foggyScore(m,null,null).score),
    [100,88,72,55,38,20]);
  assert.deepEqual(foggyScore(null,50,0), {score:null,band:null});
  assert.equal(foggyScore(0,401,0).score,0);
});

test('Indian AQI thresholds are inclusive with no wind reading', () => {
  assert.deepEqual([50,51,100,101,200,201,300,301,400,401].map(aqi => foggyScore(5000,aqi,null).score),
    [100,95,95,90,90,82,82,74,74,66]);
});

test('calm wind alone changes the display band below 2 km/h', () => {
  assert.deepEqual(foggyScore(1000,null,2), {score:88,band:'Clear run'});
  assert.deepEqual(foggyScore(1000,null,1.99), {score:80,band:'Hazy'});
});
