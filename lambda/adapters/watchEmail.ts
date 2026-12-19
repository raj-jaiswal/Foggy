import { requestSignal } from './tickBudget.ts';
import { createRequire } from 'node:module';

export interface Notice {
  subject:string;
  body:string;
  verdict:string;
}

// Lambda's Node runtime supplies AWS SDK v3. Do not load it in offline tests.
export async function sendWatchEmail(notice:Notice) {
  const from=process.env.SES_FROM_ADDRESS;
  const to=process.env.WAKE_EMAIL;
  if (!from || !to) throw Error('Missing watch mail configuration');
  const {SESClient,SendEmailCommand}=createRequire(import.meta.url)('@aws-sdk/client-ses');
  const client=new SESClient({maxAttempts:1});
  await client.send(new SendEmailCommand({
    Source:from, Destination:{ToAddresses:[to]},
    Message:{
      Subject:{Data:notice.subject,Charset:'UTF-8'},
      Body:{Text:{Data:notice.body,Charset:'UTF-8'}},
    },
  }),{abortSignal:requestSignal(4000)});
}
