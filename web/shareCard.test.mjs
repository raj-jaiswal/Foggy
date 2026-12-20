import assert from 'node:assert/strict';
import test from 'node:test';
import { cardText, drawCard } from './src/lib/shareCard.ts';

test('connection cards lead with spare or short minutes and omit the score',()=>{
  for (const [word,margin] of [['Safe','9 min spare'],['Blocked','4 min short']]) {
    const {value,detail}=cardText({kind:'connection',chance:82,date:'2026-12-18',
      verdictLine:`${word} · ${margin}`});
    assert.deepEqual([value,detail],[margin,word]);
  }
});

test('abstained connection draws its verdict and no percentage',()=>{
  const text=[];
  const context = {
    fillText(line) { text.push(line); },
    beginPath(){},roundRect(){},fill(){},arc(){},
  };
  drawCard(context,{
    kind:'connection',verdictLine:'Cannot confirm',chance:null,placeLabel:'DDU',
    date:'2026-12-18',attribution:'Foggy · RailRadar',
  },false,token=>token);
  assert.ok(text.includes('Cannot confirm'));
  assert.doesNotMatch(text.join(' '),/%|null/);
});
