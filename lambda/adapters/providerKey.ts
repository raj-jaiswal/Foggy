import { createRequire } from 'node:module';
import { requestSignal } from './tickBudget.ts';

type Provider = 'MAPPLS_API_KEY' | 'RAILRADAR_API_KEY' | 'OPENAQ_API_KEY' | 'DATA_GOV_IN_API_KEY';
type Read = (input:{Name:string;WithDecryption:true})=>Promise<string | undefined>;

const read:Read=async input=>{
  const {SSMClient,GetParameterCommand}=createRequire(import.meta.url)('@aws-sdk/client-ssm');
  const result=await new SSMClient({}).send(new GetParameterCommand(input),{abortSignal:requestSignal(3000)});
  return result.Parameter?.Value;
};

export function parameterCache(load:Read) {
  const cache=new Map<Provider,Promise<string | undefined>>();
  return (name:Provider)=>{
    const existing=cache.get(name);
    if (existing) return existing;
    const pending=load({Name:`/foggy/providers/${name}`,WithDecryption:true})
      .then(value=>value?.trim() || undefined)
      .catch(()=>undefined)
      .then(value=>{
        if (!value) cache.delete(name);
        return value;
      });
    cache.set(name,pending);
    return pending;
  };
}

const parameter=parameterCache(read);
export function providerKey(name:Provider) {
  return process.env.AWS_LAMBDA_FUNCTION_NAME ? parameter(name) : process.env[name]?.trim();
}
