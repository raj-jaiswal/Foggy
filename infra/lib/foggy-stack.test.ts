import assert from 'node:assert/strict';
import test from 'node:test';
import { App } from 'aws-cdk-lib';
import { Match, Template } from 'aws-cdk-lib/assertions';
import { FoggyStack } from './foggy-stack.ts';

const keys=['MAPPLS_API_KEY','RAILRADAR_API_KEY','OPENAQ_API_KEY','DATA_GOV_IN_API_KEY'];
for (const name of keys) delete process.env[name];
process.env.WAKE_EMAIL='test@example.org';
delete process.env.SITE_URL;

test('API-only stack retains routes and private share images with native CORS', () => {
  const app = new App({ outdir: 'cdk.out/test' });
  const template = Template.fromStack(new FoggyStack(app));
  template.resourceCountIs('AWS::ApiGatewayV2::Route', 20);
  for (const RouteKey of ['GET /share','POST /share','POST /share/card','POST /watches/{id}/switch','POST /watches/{id}/recheck','GET /air/stations','GET /watches','GET /watches/{id}','POST /watches',
    'DELETE /watches','GET /settings','PUT /settings','DELETE /settings','GET /sources']) {
    template.hasResourceProperties('AWS::ApiGatewayV2::Route', { RouteKey });
  }
  const [table] = Object.keys(template.findResources('AWS::DynamoDB::Table'));
  template.hasResourceProperties('AWS::Lambda::Function', {
    Environment:{Variables:{ TABLE_NAME:{Ref:table} }},
  });
  template.hasResourceProperties('AWS::IAM::Policy', {
    PolicyDocument:{Statement:Match.arrayWith([Match.objectLike({
      Effect:'Allow', Resource:{'Fn::GetAtt':[table,'Arn']},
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
    Runtime: 'nodejs22.x', Timeout: 30, MemorySize: 512,
    Environment: { Variables: { DATA_MODE: 'live', SITE_URL: '', SHARE_BUCKET: Match.anyValue() } },
  });
  template.hasResourceProperties('AWS::DynamoDB::Table', {
    TableName: 'Foggy', BillingMode: 'PAY_PER_REQUEST',
    KeySchema: [
      { AttributeName: 'pk', KeyType: 'HASH' },
      { AttributeName: 'sk', KeyType: 'RANGE' },
    ],
    TimeToLiveSpecification: { AttributeName: 'expiresAt', Enabled: true },
  });
  const resources=Object.values(template.toJSON().Resources) as {Type:string}[];
  assert.ok(resources.every(r=>!r.Type.includes('CloudFront') && !r.Type.startsWith('Custom::')));
  template.resourceCountIs('AWS::S3::Bucket',1);
  const [api]=Object.keys(template.findResources('AWS::ApiGatewayV2::Api'));
  assert.deepEqual(template.toJSON().Resources[api].Properties.CorsConfiguration,{
    AllowOrigins:['*'],
    AllowHeaders:['content-type','x-device-id'],
    AllowMethods:['GET','POST','PUT','DELETE'],
    AllowCredentials:false,
  });
  assert.deepEqual(Object.keys(template.toJSON().Outputs).sort(),['ApiUrl','TableName']);
  template.hasOutput('ApiUrl',{Value:{'Fn::GetAtt':[api,'ApiEndpoint']}});
  template.hasOutput('TableName',{Value:{Ref:table}});
  const [imageId] = Object.keys(template.findResources('AWS::S3::Bucket',{
    Properties:{LifecycleConfiguration:{Rules:[{Prefix:'share/',ExpirationInDays:7,Status:'Enabled'}]}},
  }));
  assert.ok(imageId);
  template.hasResource('AWS::S3::Bucket',{DeletionPolicy:'Delete',Properties:{
    LifecycleConfiguration:{Rules:[{Prefix:'share/',ExpirationInDays:7,Status:'Enabled'}]},
  }});
  template.hasResourceProperties('AWS::IAM::Policy',{PolicyDocument:{Statement:Match.arrayWith([
    Match.objectLike({Action:['s3:GetObject','s3:PutObject'],Resource:{'Fn::Join':['',[{'Fn::GetAtt':[imageId,'Arn']},'/share/*']]}}),
  ])}});
  template.hasResourceProperties('AWS::S3::Bucket', {
    PublicAccessBlockConfiguration: { BlockPublicPolicy: true, BlockPublicAcls: true },
  });
});

test('scheduled router uses a due index and the imported SES sender only',()=>{
  const app=new App({outdir:'cdk.out/context-test'});
  const template=Template.fromStack(new FoggyStack(app));
  const sender='rishitbagda2005@gmail.com';
  template.hasResourceProperties('AWS::Lambda::Function',{
    Environment:{Variables:{DATA_MODE:'live',SES_FROM_ADDRESS:sender,WAKE_EMAIL:'test@example.org',
      ...Object.fromEntries(keys.map(k=>[k,Match.absent()]))}},
  });
  template.resourceCountIs('AWS::SES::EmailIdentity',0);
  template.hasResourceProperties('AWS::Events::Rule',{
    Name:'FoggyStack',ScheduleExpression:'rate(10 minutes)',
    Targets:[Match.objectLike({InputTransformer:Match.objectLike({
      InputTemplate:Match.stringLikeRegexp('"tick":true'),InputPathsMap:{time:'$.time'},
    })})],
  });
  template.hasResourceProperties('AWS::DynamoDB::Table',{GlobalSecondaryIndexes:[Match.objectLike({
    IndexName:'DueWatches',KeySchema:[{AttributeName:'kind',KeyType:'HASH'},{AttributeName:'nextCheckAt',KeyType:'RANGE'}],
  })]});
  const policies=Object.values(template.findResources('AWS::IAM::Policy'));
  const grants=policies.flatMap(p=>p.Properties.PolicyDocument.Statement)
    .filter(s=>JSON.stringify(s.Action).includes('ses:'));
  assert.equal(grants.length,1);
  assert.deepEqual(grants[0].Action,['ses:SendEmail','ses:SendRawEmail']);
  assert.ok(JSON.stringify(grants[0].Resource).includes(`identity/${sender}`));
  assert.ok(!JSON.stringify(grants[0].Resource).includes('*'));
});

test('only four SecureString paths are readable and synth never embeds provider values',()=>{
  for (const name of keys) process.env[name]=`sentinel-${name}`;
  try {
    const app=new App({outdir:'cdk.out/ssm-test'});
    const template=Template.fromStack(new FoggyStack(app));
    assert.ok(!JSON.stringify(template.toJSON()).includes('sentinel-'));
    const policies=Object.values(template.findResources('AWS::IAM::Policy'));
    const grants=policies.flatMap(p=>p.Properties.PolicyDocument.Statement)
      .filter(s=>JSON.stringify(s.Action).includes('ssm:'));
    assert.equal(grants.length,1);
    assert.equal(grants[0].Action,'ssm:GetParameter');
    assert.deepEqual(grants[0].Resource.map((r:unknown)=>JSON.stringify(r).match(/parameter\/foggy\/providers\/[A-Z_]+/)?.[0]),
      keys.map(k=>`parameter/foggy/providers/${k}`));
    assert.ok(!JSON.stringify(grants[0].Resource).includes('*'));
  } finally {
    for (const name of keys) delete process.env[name];
  }
});
