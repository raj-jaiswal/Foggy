import { fileURLToPath } from 'node:url';
import {
  type App, CfnOutput, Duration, RemovalPolicy, Stack, aws_apigatewayv2 as gateway,
  aws_cloudfront as cdn, aws_dynamodb as db, aws_s3 as s3,
  custom_resources as cr,
  aws_events as events, aws_events_targets as targets, aws_ses as ses,
  aws_lambda as lambda, aws_iam as iam,
} from 'aws-cdk-lib';
import { HttpLambdaIntegration } from 'aws-cdk-lib/aws-apigatewayv2-integrations';
import { BucketDeployment, Source, type ISource } from 'aws-cdk-lib/aws-s3-deployment';
import { HttpOrigin, S3BucketOrigin } from 'aws-cdk-lib/aws-cloudfront-origins';
import { NodejsFunction, OutputFormat } from 'aws-cdk-lib/aws-lambda-nodejs';

export class FoggyStack extends Stack {
  constructor(app: App, siteSource?: ISource) {
    super(app, 'FoggyStack', { env: { region: 'ap-south-1' } });

    const providerNames = ['MAPPLS_API_KEY','RAILRADAR_API_KEY','OPENAQ_API_KEY','DATA_GOV_IN_API_KEY'];
    const sender='rishitbagda2005@gmail.com';
    const identity=ses.EmailIdentity.fromEmailIdentityName(this,'Sender',sender);
    const table = new db.Table(this, 'Table', {
      tableName: 'Foggy',
      partitionKey: { name: 'pk', type: db.AttributeType.STRING },
      sortKey: { name: 'sk', type: db.AttributeType.STRING },
      billingMode: db.BillingMode.PAY_PER_REQUEST,
      timeToLiveAttribute: 'expiresAt',
      removalPolicy: RemovalPolicy.DESTROY,
    });

    table.addGlobalSecondaryIndex({
      indexName:'DueWatches',
      partitionKey:{name:'kind',type:db.AttributeType.STRING},
      sortKey:{name:'nextCheckAt',type:db.AttributeType.NUMBER},
      projectionType:db.ProjectionType.ALL,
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
    const api = new gateway.HttpApi(this, 'Api');
    const prefix = new cdn.Function(this, 'ApiPrefix', {
      code: cdn.FunctionCode.fromInline(`function handler(event) {
        var request = event.request;
        request.uri = request.uri.slice(4);
        return request;
      }`),
    });
    const index = new cdn.Function(this, 'DirectoryIndex', {
      code: cdn.FunctionCode.fromInline(`function handler(event) {
        var request = event.request;
        if (request.uri.slice(-1) === '/') request.uri += 'index.html';
        return request;
      }`),
    });
    const rewrite = new cdn.Function(this, 'SharePath', {
      code:cdn.FunctionCode.fromInline(`function handler(event) {
        var request = event.request;
        if (/^[/]share-images[/][a-f0-9]{64}[.]png$/.test(request.uri)) {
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
        functionAssociations: [{eventType:cdn.FunctionEventType.VIEWER_REQUEST, function:index}],
        viewerProtocolPolicy: cdn.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
      },
      additionalBehaviors:{
        '/api/*': {
          origin: new HttpOrigin(`${api.apiId}.execute-api.${this.region}.${this.urlSuffix}`, {
            protocolPolicy: cdn.OriginProtocolPolicy.HTTPS_ONLY,
          }),
          viewerProtocolPolicy: cdn.ViewerProtocolPolicy.HTTPS_ONLY,
          allowedMethods: cdn.AllowedMethods.ALLOW_ALL,
          cachePolicy: cdn.CachePolicy.CACHING_DISABLED,
          originRequestPolicy: cdn.OriginRequestPolicy.ALL_VIEWER_EXCEPT_HOST_HEADER,
          functionAssociations: [{eventType:cdn.FunctionEventType.VIEWER_REQUEST, function:prefix}],
        },
        '/share-images/*': {
          origin:S3BucketOrigin.withOriginAccessControl(images),
          viewerProtocolPolicy:cdn.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
          cachePolicy:cdn.CachePolicy.CACHING_DISABLED, functionAssociations:viewer,
        },
      },
    });
    const origin = `https://${distribution.distributionDomainName}`;
    new CfnOutput(this, 'SiteUrl', {value:origin});
    new CfnOutput(this, 'ApiUrl', {value:api.apiEndpoint});

    // The distribution already references api.apiId. Apply CORS once both resources exist
    // so the API does not depend on its own CloudFront origin during creation.
    new cr.AwsCustomResource(this, 'ApiCors', {
      installLatestAwsSdk:false,
      onUpdate:{
        service:'@aws-sdk/client-apigatewayv2',
        action:'updateApi',
        physicalResourceId:cr.PhysicalResourceId.of(api.apiId),
        parameters:{
          ApiId:api.apiId,
          CorsConfiguration:{
            AllowOrigins:[origin,'https://*.vercel.app','https://*.amplifyapp.com','http://localhost:3100'],
            AllowHeaders:['content-type','x-device-id'],
            AllowMethods:['GET','POST','PUT','DELETE','OPTIONS'],
            AllowCredentials:false,
          },
        },
      },
      policy:cr.AwsCustomResourcePolicy.fromStatements([new iam.PolicyStatement({
        actions:['apigateway:PATCH'],
        resources:[`arn:${this.partition}:apigateway:${this.region}::/apis/${api.apiId}`],
      })]),
    });
    new BucketDeployment(this, 'DeploySite', {
      sources: [siteSource ?? Source.asset(fileURLToPath(new URL('../../web/out', import.meta.url)))],
      destinationBucket: bucket,
      prune: true,
      distribution,
      distributionPaths: ['/*'],
    });

    const router = new NodejsFunction(this, 'Router', {
      entry: fileURLToPath(new URL('../../lambda/api/index.ts', import.meta.url)),
      runtime: lambda.Runtime.NODEJS_22_X,
      bundling: { format: OutputFormat.ESM },
      timeout: Duration.seconds(30),
      memorySize: 512,
      environment: {
        DATA_MODE: 'live', TABLE_NAME: table.tableName,
        SHARE_BUCKET: images.bucketName, SHARE_ORIGIN: origin,
        SES_FROM_ADDRESS: sender, WAKE_EMAIL: process.env.WAKE_EMAIL?.trim() || sender,
      },
    });
    router.addToRolePolicy(new iam.PolicyStatement({
      actions: ['ssm:GetParameter'],
      resources: providerNames.map(name=>this.formatArn({service:'ssm',resource:`parameter/foggy/providers/${name}`})),
    }));
    router.addToRolePolicy(new iam.PolicyStatement({
      actions:['dynamodb:PutItem','dynamodb:GetItem','dynamodb:Query','dynamodb:DeleteItem','dynamodb:UpdateItem'],
      resources:[table.tableArn],
    }));
    router.addToRolePolicy(new iam.PolicyStatement({
      actions:['dynamodb:Query'],resources:[`${table.tableArn}/index/DueWatches`],
    }));
    router.addToRolePolicy(new iam.PolicyStatement({
      actions:['ses:SendEmail','ses:SendRawEmail'],resources:[identity.emailIdentityArn],
    }));
    new events.Rule(this,'WatchTick',{
      ruleName:this.stackName,
      schedule:events.Schedule.rate(Duration.minutes(10)),
      targets:[new targets.LambdaFunction(router,{
        event:events.RuleTargetInput.fromObject({tick:true,time:events.EventField.time}),
      })],
    });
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
