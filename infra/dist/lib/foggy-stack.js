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
exports.FoggyStack = void 0;
const fs = __importStar(require("node:fs"));
const path = __importStar(require("node:path"));
const cdk = __importStar(require("aws-cdk-lib"));
const apigwv2 = __importStar(require("aws-cdk-lib/aws-apigatewayv2"));
const aws_apigatewayv2_integrations_1 = require("aws-cdk-lib/aws-apigatewayv2-integrations");
const cloudfront = __importStar(require("aws-cdk-lib/aws-cloudfront"));
const origins = __importStar(require("aws-cdk-lib/aws-cloudfront-origins"));
const cloudwatch = __importStar(require("aws-cdk-lib/aws-cloudwatch"));
const dynamodb = __importStar(require("aws-cdk-lib/aws-dynamodb"));
const events = __importStar(require("aws-cdk-lib/aws-events"));
const targets = __importStar(require("aws-cdk-lib/aws-events-targets"));
const s3 = __importStar(require("aws-cdk-lib/aws-s3"));
const s3deploy = __importStar(require("aws-cdk-lib/aws-s3-deployment"));
const lambdas_1 = require("./lambdas");
class FoggyStack extends cdk.Stack {
    constructor(scope, id, props) {
        super(scope, id, props);
        const table = new dynamodb.Table(this, 'FoggyTable', {
            tableName: 'Foggy',
            partitionKey: { name: 'pk', type: dynamodb.AttributeType.STRING },
            sortKey: { name: 'sk', type: dynamodb.AttributeType.STRING },
            billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
            timeToLiveAttribute: 'expiresAt',
            removalPolicy: cdk.RemovalPolicy.DESTROY,
        });
        const siteBucket = new s3.Bucket(this, 'SiteBucket', {
            blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
            enforceSSL: true,
            removalPolicy: cdk.RemovalPolicy.DESTROY,
            autoDeleteObjects: true,
        });
        const mediaBucket = new s3.Bucket(this, 'MediaBucket', {
            bucketName: `foggy-fixtures-${this.account}-${this.region}`,
            blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
            enforceSSL: true,
            removalPolicy: cdk.RemovalPolicy.DESTROY,
            autoDeleteObjects: true,
            lifecycleRules: [
                {
                    id: 'ExpireShareImagesAfter7Days',
                    prefix: 'shares/',
                    expiration: cdk.Duration.days(7),
                    enabled: true,
                },
            ],
        });
        // CloudFront Function to support Next.js static export paths and dynamic [id] routes
        const urlRewriteFn = new cloudfront.Function(this, 'StaticRouteRewriteFn', {
            code: cloudfront.FunctionCode.fromInline(`
        function handler(event) {
          var req = event.request;
          var uri = req.uri;
          if (uri.indexOf('/shares/') === 0) {
            return req;
          }
          var mAlt = uri.match(/^\\/watch\\/([^/]+)\\/alternatives\\/?$/);
          if (mAlt && mAlt[1] !== '_') {
            req.uri = '/watch/_/alternatives/index.html';
            return req;
          }
          var mWake = uri.match(/^\\/watch\\/([^/]+)\\/wake\\/?$/);
          if (mWake && mWake[1] !== '_') {
            req.uri = '/watch/_/wake/index.html';
            return req;
          }
          var mWatch = uri.match(/^\\/watch\\/([^/]+)\\/?$/);
          if (mWatch && mWatch[1] !== 'new' && mWatch[1] !== 'connection' && mWatch[1] !== 'departure' && mWatch[1] !== '_') {
            req.uri = '/watch/_/index.html';
            return req;
          }
          var mStation = uri.match(/^\\/air\\/station\\/([^/]+)\\/?$/);
          if (mStation && mStation[1] !== '_') {
            req.uri = '/air/station/_/index.html';
            return req;
          }
          if (uri.endsWith('/')) {
            req.uri = uri + 'index.html';
          } else if (uri.indexOf('.') === -1) {
            req.uri = uri + '/index.html';
          }
          return req;
        }
      `),
        });
        const distribution = new cloudfront.Distribution(this, 'FoggyDistribution', {
            defaultRootObject: 'index.html',
            defaultBehavior: {
                origin: origins.S3BucketOrigin.withOriginAccessControl(siteBucket),
                viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
                cachePolicy: cloudfront.CachePolicy.CACHING_OPTIMIZED,
                functionAssociations: [
                    {
                        function: urlRewriteFn,
                        eventType: cloudfront.FunctionEventType.VIEWER_REQUEST,
                    },
                ],
            },
            additionalBehaviors: {
                '/shares/*': {
                    origin: origins.S3BucketOrigin.withOriginAccessControl(mediaBucket),
                    viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
                    cachePolicy: cloudfront.CachePolicy.CACHING_OPTIMIZED,
                },
            },
        });
        const { apiLambda, tickLambda } = (0, lambdas_1.createFoggyLambdas)(this, {
            table,
            mediaBucket,
            shareCdnBaseUrl: `https://${distribution.distributionDomainName}`,
        });
        const httpApi = new apigwv2.HttpApi(this, 'FoggyHttpApi', {
            apiName: 'FoggyApi',
            corsPreflight: {
                allowOrigins: ['*'],
                allowMethods: [
                    apigwv2.CorsHttpMethod.GET,
                    apigwv2.CorsHttpMethod.POST,
                    apigwv2.CorsHttpMethod.PUT,
                    apigwv2.CorsHttpMethod.DELETE,
                    apigwv2.CorsHttpMethod.OPTIONS,
                ],
                allowHeaders: ['content-type', 'x-foggy-device', 'x-foggy-demo'],
                maxAge: cdk.Duration.hours(1),
            },
        });
        const apiIntegration = new aws_apigatewayv2_integrations_1.HttpLambdaIntegration('FoggyApiIntegration', apiLambda);
        httpApi.addRoutes({
            path: '/{proxy+}',
            methods: [
                apigwv2.HttpMethod.GET,
                apigwv2.HttpMethod.POST,
                apigwv2.HttpMethod.PUT,
                apigwv2.HttpMethod.DELETE,
            ],
            integration: apiIntegration,
        });
        const defaultStage = httpApi.defaultStage?.node.defaultChild;
        if (defaultStage) {
            defaultStage.defaultRouteSettings = {
                throttlingBurstLimit: 50,
                throttlingRateLimit: 25,
            };
        }
        // 10-minute EventBridge periodic refresh
        new events.Rule(this, 'TenMinuteRefreshRule', {
            schedule: events.Schedule.rate(cdk.Duration.minutes(10)),
            targets: [new targets.LambdaFunction(tickLambda)],
        });
        const repoRoot = __dirname.includes(`${path.sep}dist${path.sep}`)
            ? path.resolve(__dirname, '../../..')
            : path.resolve(__dirname, '../..');
        // Deploy static export if web/out exists
        const webOutDir = path.join(repoRoot, 'web/out');
        if (fs.existsSync(webOutDir)) {
            new s3deploy.BucketDeployment(this, 'DeployWebExport', {
                sources: [s3deploy.Source.asset(webOutDir)],
                destinationBucket: siteBucket,
                distribution,
                distributionPaths: ['/*'],
            });
        }
        // Seed initial fixtures into media bucket
        const fixturesDir = path.join(repoRoot, 'lambda/fixtures');
        if (fs.existsSync(fixturesDir)) {
            new s3deploy.BucketDeployment(this, 'SeedFixtures', {
                sources: [s3deploy.Source.asset(fixturesDir)],
                destinationBucket: mediaBucket,
                destinationKeyPrefix: 'fixtures/seed',
            });
        }
        // CloudWatch Dashboard & Adapter Failure Alarm
        const sources = [
            'open-meteo',
            'open-meteo-air',
            'railradar',
            'cpcb',
            'openaq',
            'mappls',
            'osrm',
        ];
        const dashboard = new cloudwatch.Dashboard(this, 'FoggyDashboard', {
            dashboardName: 'FoggyObservability',
        });
        dashboard.addWidgets(new cloudwatch.GraphWidget({
            title: 'Source Latency (ms)',
            left: sources.map((src) => new cloudwatch.Metric({
                namespace: 'Foggy',
                metricName: 'SourceLatency',
                dimensionsMap: { Source: src },
                statistic: 'Average',
                period: cdk.Duration.minutes(5),
            })),
            width: 12,
        }), new cloudwatch.GraphWidget({
            title: 'Source Failures',
            left: sources.map((src) => new cloudwatch.Metric({
                namespace: 'Foggy',
                metricName: 'SourceFailure',
                dimensionsMap: { Source: src },
                statistic: 'Sum',
                period: cdk.Duration.minutes(5),
            })),
            width: 12,
        }));
        dashboard.addWidgets(new cloudwatch.GraphWidget({
            title: 'RailRadar Monthly Quota Used',
            left: [
                new cloudwatch.Metric({
                    namespace: 'Foggy',
                    metricName: 'RailQuotaUsed',
                    dimensionsMap: { Source: 'railradar' },
                    statistic: 'Maximum',
                    period: cdk.Duration.minutes(5),
                }),
            ],
            width: 12,
        }), new cloudwatch.GraphWidget({
            title: 'Lambda Invocations & Errors',
            left: [apiLambda.metricInvocations(), tickLambda.metricInvocations()],
            right: [apiLambda.metricErrors(), tickLambda.metricErrors()],
            width: 12,
        }));
        new cloudwatch.Alarm(this, 'AdapterFailureAlarm', {
            alarmName: 'FoggyAdapterFailureRate',
            metric: new cloudwatch.Metric({
                namespace: 'Foggy',
                metricName: 'SourceFailure',
                dimensionsMap: { Source: 'railradar' },
                statistic: 'Sum',
                period: cdk.Duration.minutes(15),
            }),
            threshold: 5,
            evaluationPeriods: 1,
            treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
        });
        new cdk.CfnOutput(this, 'WebUrl', {
            value: `https://${distribution.distributionDomainName}`,
        });
        new cdk.CfnOutput(this, 'ApiUrl', {
            value: httpApi.apiEndpoint,
        });
        new cdk.CfnOutput(this, 'TableName', {
            value: table.tableName,
        });
        new cdk.CfnOutput(this, 'FixturesBucketName', {
            value: mediaBucket.bucketName,
        });
        new cdk.CfnOutput(this, 'DashboardName', {
            value: dashboard.dashboardName,
        });
    }
}
exports.FoggyStack = FoggyStack;
