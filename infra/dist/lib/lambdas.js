"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.createFoggyLambdas = createFoggyLambdas;
const path = __importStar(require("node:path"));
const cdk = __importStar(require("aws-cdk-lib"));
const iam = __importStar(require("aws-cdk-lib/aws-iam"));
const lambda = __importStar(require("aws-cdk-lib/aws-lambda"));
const aws_lambda_nodejs_1 = require("aws-cdk-lib/aws-lambda-nodejs");
function createFoggyLambdas(scope, props) {
    const stack = cdk.Stack.of(scope);
    const repoRoot = __dirname.includes(`${path.sep}dist${path.sep}`)
        ? path.resolve(__dirname, '../../..')
        : path.resolve(__dirname, '../..');
    const lambdaRoot = path.join(repoRoot, 'lambda');
    const fixturesDir = path.join(lambdaRoot, 'fixtures');
    const commonEnv = {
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
        format: aws_lambda_nodejs_1.OutputFormat.ESM,
        target: 'node20',
        sourceMap: true,
        minify: true,
        externalModules: ['@aws-sdk/*'],
        commandHooks: {
            beforeBundling: () => [],
            beforeInstall: () => [],
            afterBundling: (_inputDir, outputDir) => [
                process.platform === 'win32'
                    ? `xcopy /E /I /Y "${fixturesDir}" "${path.join(outputDir, 'fixtures')}"`
                    : `mkdir -p "${path.join(outputDir, 'fixtures')}" && cp -R "${fixturesDir}/." "${path.join(outputDir, 'fixtures')}"`,
            ],
        },
    };
    const wakeLambda = new aws_lambda_nodejs_1.NodejsFunction(scope, 'WakeLambda', {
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
    const apiLambda = new aws_lambda_nodejs_1.NodejsFunction(scope, 'ApiLambda', {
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
    const tickLambda = new aws_lambda_nodejs_1.NodejsFunction(scope, 'TickLambda', {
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
