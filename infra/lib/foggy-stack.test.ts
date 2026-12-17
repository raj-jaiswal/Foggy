import test from 'node:test';
import { App } from 'aws-cdk-lib';
import { Template } from 'aws-cdk-lib/assertions';
import { FoggyStack } from './foggy-stack.ts';

test('fixture stack exposes health and fog routes and keeps a private site origin', () => {
  const app = new App({ outdir: 'cdk.out/test' });
  const template = Template.fromStack(new FoggyStack(app));
  template.resourceCountIs('AWS::ApiGatewayV2::Route', 5);
  template.hasResourceProperties('AWS::ApiGatewayV2::Route', { RouteKey: 'GET /air/window' });
  template.hasResourceProperties('AWS::ApiGatewayV2::Route', { RouteKey: 'GET /connection/preview' });
  template.hasResourceProperties('AWS::ApiGatewayV2::Route', { RouteKey: 'GET /departure/preview' });
  template.hasResourceProperties('AWS::ApiGatewayV2::Route', { RouteKey: 'GET /fog/curve' });
  template.hasResourceProperties('AWS::ApiGatewayV2::Route', { RouteKey: 'GET /health' });
  template.hasResourceProperties('AWS::ApiGatewayV2::Integration', {
    IntegrationType: 'AWS_PROXY', PayloadFormatVersion: '2.0',
  });
  template.hasResourceProperties('AWS::Lambda::Function', {
    Runtime: 'nodejs22.x', Environment: { Variables: { DATA_MODE: 'fixtures' } },
  });
  template.hasResourceProperties('AWS::DynamoDB::Table', {
    TableName: 'Foggy', BillingMode: 'PAY_PER_REQUEST',
    KeySchema: [
      { AttributeName: 'pk', KeyType: 'HASH' },
      { AttributeName: 'sk', KeyType: 'RANGE' },
    ],
    TimeToLiveSpecification: { AttributeName: 'expiresAt', Enabled: true },
  });
  template.resourceCountIs('AWS::CloudFront::OriginAccessControl', 1);
  template.hasResourceProperties('AWS::S3::Bucket', {
    PublicAccessBlockConfiguration: { BlockPublicPolicy: true, BlockPublicAcls: true },
  });
});
