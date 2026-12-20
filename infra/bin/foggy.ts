import { App } from 'aws-cdk-lib';
import { FoggyStack } from '../lib/foggy-stack.ts';

const app = new App({ outdir: 'cdk.out' });
new FoggyStack(app);
app.synth();
