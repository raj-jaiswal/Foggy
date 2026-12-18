import assert from 'node:assert/strict';
import test from 'node:test';
import { App } from 'aws-cdk-lib';
import { Match, Template } from 'aws-cdk-lib/assertions';
import { FoggyStack } from './foggy-stack.ts';

test('fixture stack exposes health and fog routes and keeps a private site origin', () => {
  const app = new App({ outdir: 'cdk.out/test' });
  const template = Template.fromStack(new FoggyStack(app));
  template.resourceCountIs('AWS::ApiGatewayV2::Route', 19);
  for (const RouteKey of ['GET /share','POST /share','POST /share/card','POST /watches/{id}/switch','POST /watches/{id}/recheck','GET /air/stations','GET /watches','GET /watches/{id}','POST /watches',
    'DELETE /watches','GET /settings','PUT /settings','DELETE /settings']) {
    template.hasResourceProperties('AWS::ApiGatewayV2::Route', { RouteKey });
  }
  const [table] = Object.keys(template.findResources('AWS::DynamoDB::Table'));
  template.hasResourceProperties('AWS::Lambda::Function', {
    Environment:{Variables:{ TABLE_NAME:{Ref:table} }},
  });
  template.hasResourceProperties('AWS::ApiGatewayV2::Api', {
    CorsConfiguration:{AllowMethods:Match.arrayWith(['PUT','DELETE']),AllowHeaders:Match.arrayWith(['x-device-id'])},
  });
  // Both writes in TransactWriteItems are conditional Puts on this one table.
  template.resourceCountIs('AWS::IAM::Policy', 1);
  template.hasResourceProperties('AWS::IAM::Policy', {
    PolicyDocument:{Statement:Match.arrayWith([Match.objectLike({
      Effect:'Allow', Resource:[{'Fn::GetAtt':[table,'Arn']}],
      Action:['dynamodb:PutItem','dynamodb:GetItem','dynamodb:Query','dynamodb:DeleteItem','dynamodb:UpdateItem'],
    })])},
  });
  template.hasResourceProperties('AWS::ApiGatewayV2::Route', { RouteKey: 'POST /connection/evaluate' });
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
  template.resourceCountIs('AWS::CloudFront::OriginAccessControl', 2);
  const [imageId] = Object.keys(template.findResources('AWS::S3::Bucket',{
    Properties:{LifecycleConfiguration:{Rules:[{Prefix:'share/',ExpirationInDays:7,Status:'Enabled'}]}},
  }));
  assert.ok(imageId);
  template.hasResource('AWS::S3::Bucket',{DeletionPolicy:'Delete',Properties:{
    LifecycleConfiguration:{Rules:[{Prefix:'share/',ExpirationInDays:7,Status:'Enabled'}]},
  }});
  template.hasResourceProperties('AWS::IAM::Policy',{PolicyDocument:{Statement:Match.arrayWith([
    Match.objectLike({Action:'s3:PutObject',Resource:{'Fn::Join':['',[{'Fn::GetAtt':[imageId,'Arn']},'/share/*']]}}),
  ])}});
  const dist = Object.values(template.findResources('AWS::CloudFront::Distribution'))[0].Properties.DistributionConfig;
  assert.equal(dist.Origins.length,2);
  const behavior = dist.CacheBehaviors.find((b:{PathPattern:string})=>b.PathPattern.endsWith('share-images/*'));
  assert.ok(behavior.FunctionAssociations.length);
  assert.notEqual(behavior.TargetOriginId,dist.DefaultCacheBehavior.TargetOriginId);
  assert.ok(dist.Origins.some((o:{Id:string})=>o.Id===behavior.TargetOriginId && JSON.stringify(o).includes(imageId)));
  template.hasResourceProperties('AWS::S3::Bucket', {
    PublicAccessBlockConfiguration: { BlockPublicPolicy: true, BlockPublicAcls: true },
  });
});
