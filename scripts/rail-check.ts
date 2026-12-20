import { railRadar } from '../lambda/adapters/railRadar.ts';

const number = process.argv[2];
if (!number || process.argv.length !== 3) {
  console.error('Usage: npm run rail:check -- <trainNumber>');
  process.exitCode = 1;
} else {
  const pair = await railRadar.checkTrain(number);
  if (!pair) {
    console.error('No verified arrival/departure pair available.');
    process.exitCode = 1;
  } else {
    console.log(JSON.stringify(pair,null,2));
  }
}
