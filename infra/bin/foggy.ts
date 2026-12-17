#!/usr/bin/env node
import * as cdk from 'aws-cdk-lib';
import { FoggyStack } from '../lib/foggy-stack';

const app = new cdk.App();

new FoggyStack(app, 'FoggyStack', {
  env: {
    account: process.env.CDK_DEFAULT_ACCOUNT,
    region: 'ap-south-1',
  },
  description: 'Foggy winter morning companion serverless stack',
});
