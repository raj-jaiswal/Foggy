import * as path from 'node:path';
import * as cdk from 'aws-cdk-lib';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import { NodejsFunction, OutputFormat } from 'aws-cdk-lib/aws-lambda-nodejs';
import type * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import type * as s3 from 'aws-cdk-lib/aws-s3';
import type { Construct } from 'constructs';

export interface FoggyLambdasProps {
  table: dynamodb.Table;
  mediaBucket: s3.Bucket;
  shareCdnBaseUrl: string;
}

export interface FoggyLambdasResult {
  apiLambda: NodejsFunction;
  tickLambda: NodejsFunction;
  wakeLambda: NodejsFunction;
  schedulerRole: iam.Role;
}

export function createFoggyLambdas(
  scope: Construct,
  props: FoggyLambdasProps
): FoggyLambdasResult {
  const stack = cdk.Stack.of(scope);
  const repoRoot = __dirname.includes(`${path.sep}dist${path.sep}`)
    ? path.resolve(__dirname, '../../..')
    : path.resolve(__dirname, '../..');
  const lambdaRoot = path.join(repoRoot, 'lambda');
  const fixturesDir = path.join(lambdaRoot, 'fixtures');

  const commonEnv: Record<string, string> = {
    DATA_MODE: process.env.DATA_MODE || 'live',
    FIXTURES_BUCKET: props.mediaBucket.bucketName,
    SHARE_BUCKET: props.mediaBucket.bucketName,
    SHARE_CDN_BASE_URL: props.shareCdnBaseUrl,
    TABLE_NAME: props.table.tableName,
    RAILRADAR_MONTHLY_QUOTA: process.env.RAILRADAR_MONTHLY_QUOTA || '500',
    RAILRADAR_GUARD_LIMIT: process.env.RAILRADAR_GUARD_LIMIT || '460',
    BEDROCK_ENABLED: process.env.BEDROCK_ENABLED || 'false',
    SSM_PREFIX: '/foggy',
    NODE_OPTIONS: '--enable-source-maps',
  };

  const bundling = {
    format: OutputFormat.ESM,
    target: 'node20',
    sourceMap: true,
    minify: true,
    externalModules: ['@aws-sdk/*'],
    commandHooks: {
      beforeBundling: () => [],
      beforeInstall: () => [],
      afterBundling: (_inputDir: string, outputDir: string) => [
        process.platform === 'win32'
          ? `xcopy /E /I /Y "${fixturesDir}" "${path.join(outputDir, 'fixtures')}"`
          : `mkdir -p "${path.join(outputDir, 'fixtures')}" && cp -R "${fixturesDir}/." "${path.join(outputDir, 'fixtures')}"`,
      ],
    },
  };

  const wakeLambda = new NodejsFunction(scope, 'WakeLambda', {
    functionName: 'foggy-wake',
    runtime: lambda.Runtime.NODEJS_20_X,
    architecture: lambda.Architecture.ARM_64,
    entry: path.join(lambdaRoot, 'engine/wake.ts'),
    handler: 'handler',
    timeout: cdk.Duration.seconds(15),
    memorySize: 256,
    environment: commonEnv,
    bundling,
  });

  const schedulerRole = new iam.Role(scope, 'SchedulerInvokeRole', {
    assumedBy: new iam.ServicePrincipal('scheduler.amazonaws.com'),
  });
  wakeLambda.grantInvoke(schedulerRole);

  const apiLambda = new NodejsFunction(scope, 'ApiLambda', {
    functionName: 'foggy-api',
    runtime: lambda.Runtime.NODEJS_20_X,
    architecture: lambda.Architecture.ARM_64,
    entry: path.join(lambdaRoot, 'api/index.ts'),
    handler: 'handler',
    timeout: cdk.Duration.seconds(20),
    memorySize: 512,
    environment: {
      ...commonEnv,
      WAKE_LAMBDA_ARN: wakeLambda.functionArn,
      SCHEDULER_ROLE_ARN: schedulerRole.roleArn,
    },
    bundling,
  });

  const tickLambda = new NodejsFunction(scope, 'TickLambda', {
    functionName: 'foggy-tick',
    runtime: lambda.Runtime.NODEJS_20_X,
    architecture: lambda.Architecture.ARM_64,
    entry: path.join(lambdaRoot, 'engine/tick.ts'),
    handler: 'handler',
    timeout: cdk.Duration.seconds(30),
    memorySize: 512,
    environment: commonEnv,
    bundling,
  });

  const ssmPolicy = new iam.PolicyStatement({
    actions: ['ssm:GetParameters', 'ssm:GetParameter'],
    resources: [
      `arn:aws:ssm:${stack.region}:${stack.account}:parameter/foggy/*`,
    ],
  });

  const cwPolicy = new iam.PolicyStatement({
    actions: ['cloudwatch:PutMetricData'],
    resources: ['*'],
  });

  const sesPolicy = new iam.PolicyStatement({
    actions: ['ses:SendEmail', 'ses:SendRawEmail'],
    resources: ['*'],
  });

  const bedrockPolicy = new iam.PolicyStatement({
    actions: ['bedrock:InvokeModel'],
    resources: ['*'],
  });

  const schedulerPolicy = new iam.PolicyStatement({
    actions: ['scheduler:CreateSchedule', 'scheduler:DeleteSchedule'],
    resources: [
      `arn:aws:scheduler:${stack.region}:${stack.account}:schedule/default/foggy-*`,
    ],
  });

  const passRolePolicy = new iam.PolicyStatement({
    actions: ['iam:PassRole'],
    resources: [schedulerRole.roleArn],
  });

  for (const fn of [apiLambda, tickLambda, wakeLambda]) {
    props.table.grantReadWriteData(fn);
    props.mediaBucket.grantReadWrite(fn);
    fn.addToRolePolicy(ssmPolicy);
    fn.addToRolePolicy(cwPolicy);
    fn.addToRolePolicy(sesPolicy);
    fn.addToRolePolicy(bedrockPolicy);
  }

  apiLambda.addToRolePolicy(schedulerPolicy);
  apiLambda.addToRolePolicy(passRolePolicy);

  return {
    apiLambda,
    tickLambda,
    wakeLambda,
    schedulerRole,
  };
}
