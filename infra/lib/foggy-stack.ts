import { fileURLToPath } from 'node:url';
import {
  type App, Duration, RemovalPolicy, Stack, aws_apigatewayv2 as gateway,
  aws_cloudfront as cdn, aws_dynamodb as db, aws_s3 as s3,
  aws_lambda as lambda, aws_iam as iam,
} from 'aws-cdk-lib';
import { HttpLambdaIntegration } from 'aws-cdk-lib/aws-apigatewayv2-integrations';
import { S3BucketOrigin } from 'aws-cdk-lib/aws-cloudfront-origins';
import { NodejsFunction, OutputFormat } from 'aws-cdk-lib/aws-lambda-nodejs';

export class FoggyStack extends Stack {
  constructor(app: App) {
    super(app, 'FoggyStack', { env: { region: 'ap-south-1' } });

    const table = new db.Table(this, 'Table', {
      tableName: 'Foggy',
      partitionKey: { name: 'pk', type: db.AttributeType.STRING },
      sortKey: { name: 'sk', type: db.AttributeType.STRING },
      billingMode: db.BillingMode.PAY_PER_REQUEST,
      timeToLiveAttribute: 'expiresAt',
      removalPolicy: RemovalPolicy.DESTROY,
    });

    const bucket = new s3.Bucket(this, 'Site', {
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      removalPolicy: RemovalPolicy.DESTROY,
    });
    const images = new s3.Bucket(this, 'ShareImages', {
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      removalPolicy: RemovalPolicy.DESTROY,
      lifecycleRules: [{prefix:'share/',expiration:Duration.days(7)}],
    });
    const rewrite = new cdn.Function(this, 'SharePath', {
      code:cdn.FunctionCode.fromInline(`function handler(event) {
        var request = event.request;
        if (request.uri === '/s/') request.uri = '/s/index.html';
        else if (/^[/]share-images[/][a-f0-9]{64}[.]png$/.test(request.uri)) {
          request.uri = request.uri.replace('/share-images/', '/share/');
        } else return {statusCode:404};
        return request;
      }`),
    });
    const viewer = [{eventType:cdn.FunctionEventType.VIEWER_REQUEST, function:rewrite}];
    const site = S3BucketOrigin.withOriginAccessControl(bucket);
    const distribution = new cdn.Distribution(this, 'Distribution', {
      defaultRootObject: 'index.html',
      defaultBehavior: {
        origin: site,
        viewerProtocolPolicy: cdn.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
      },
      additionalBehaviors:{
        '/s/': {origin:site,viewerProtocolPolicy:cdn.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,functionAssociations:viewer},
        '/share-images/*': {
          origin:S3BucketOrigin.withOriginAccessControl(images),
          viewerProtocolPolicy:cdn.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
          cachePolicy:cdn.CachePolicy.CACHING_DISABLED, functionAssociations:viewer,
        },
      },
      errorResponses: [403, 404].map(httpStatus => ({
        httpStatus, responseHttpStatus: 404, responsePagePath: '/404.html',
      })),
    });

    const api = new gateway.HttpApi(this, 'Api', {
      corsPreflight: {
        allowOrigins: [`https://${distribution.distributionDomainName}`],
        allowMethods: [gateway.CorsHttpMethod.GET, gateway.CorsHttpMethod.POST, gateway.CorsHttpMethod.PUT, gateway.CorsHttpMethod.DELETE],
        allowHeaders: ['content-type', 'x-device-id'],
      },
    });
    const router = new NodejsFunction(this, 'Router', {
      entry: fileURLToPath(new URL('../../lambda/api/index.ts', import.meta.url)),
      runtime: lambda.Runtime.NODEJS_22_X,
      bundling: { format: OutputFormat.ESM },
      environment: { DATA_MODE: 'fixtures', TABLE_NAME: table.tableName,
        SHARE_BUCKET:images.bucketName, SHARE_ORIGIN:`https://${distribution.distributionDomainName}` },
    });
    table.grant(router, 'dynamodb:PutItem', 'dynamodb:GetItem', 'dynamodb:Query', 'dynamodb:DeleteItem', 'dynamodb:UpdateItem');
    router.addToRolePolicy(new iam.PolicyStatement({
      actions:['s3:PutObject'], resources:[images.arnForObjects('share/*')],
    }));
    const integration = new HttpLambdaIntegration('Health', router);
    api.addRoutes({path:'/share',methods:[gateway.HttpMethod.GET,gateway.HttpMethod.POST],integration});
    api.addRoutes({path:'/share/card',methods:[gateway.HttpMethod.POST],integration});
    api.addRoutes({
      path: '/settings',
      methods: [gateway.HttpMethod.GET, gateway.HttpMethod.PUT, gateway.HttpMethod.DELETE],
      integration,
    });
    api.addRoutes({
      path: '/watches',
      methods: [gateway.HttpMethod.GET, gateway.HttpMethod.POST, gateway.HttpMethod.DELETE],
      integration,
    });
    for (const action of ['switch','recheck']) {
      api.addRoutes({path:`/watches/{id}/${action}`, methods:[gateway.HttpMethod.POST], integration});
    }
    api.addRoutes({
      path: '/watches/{id}',
      methods: [gateway.HttpMethod.GET],
      integration,
    });
    api.addRoutes({
      path: '/health',
      methods: [gateway.HttpMethod.GET],
      integration,
    });
    api.addRoutes({
      path: '/air/stations',
      methods: [gateway.HttpMethod.GET],
      integration,
    });
    api.addRoutes({
      path: '/air/window',
      methods: [gateway.HttpMethod.GET],
      integration,
    });
    api.addRoutes({
      path: '/connection/evaluate',
      methods: [gateway.HttpMethod.POST],
      integration,
    });
    api.addRoutes({
      path: '/connection/preview',
      methods: [gateway.HttpMethod.GET],
      integration,
    });
    api.addRoutes({
      path: '/departure/preview',
      methods: [gateway.HttpMethod.GET],
      integration,
    });
    api.addRoutes({
      path: '/fog/curve',
      methods: [gateway.HttpMethod.GET],
      integration,
    });
  }
}
