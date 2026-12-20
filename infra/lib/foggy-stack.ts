import { fileURLToPath } from 'node:url';
import {
  type App, CfnOutput, Duration, RemovalPolicy, Stack, aws_apigatewayv2 as gateway,
  aws_dynamodb as db, aws_s3 as s3,
  aws_events as events, aws_events_targets as targets, aws_ses as ses,
  aws_lambda as lambda, aws_iam as iam,
} from 'aws-cdk-lib';
import { HttpLambdaIntegration } from 'aws-cdk-lib/aws-apigatewayv2-integrations';
import { NodejsFunction, OutputFormat } from 'aws-cdk-lib/aws-lambda-nodejs';

export class FoggyStack extends Stack {
  constructor(app: App) {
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

    const images = new s3.Bucket(this, 'ShareImages', {
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      removalPolicy: RemovalPolicy.DESTROY,
      lifecycleRules: [{prefix:'share/',expiration:Duration.days(7)}],
    });
    const allowOrigins = ['*'];
    const api = new gateway.HttpApi(this, 'Api', {
      corsPreflight: {
        allowOrigins,
        allowHeaders: ['content-type', 'x-device-id'],
        allowMethods: [gateway.CorsHttpMethod.GET, gateway.CorsHttpMethod.POST,
          gateway.CorsHttpMethod.PUT, gateway.CorsHttpMethod.DELETE],
        allowCredentials: false,
      },
    });
    new CfnOutput(this, 'ApiUrl', {value:api.apiEndpoint});
    new CfnOutput(this, 'TableName', {value:table.tableName});

    const router = new NodejsFunction(this, 'Router', {
      entry: fileURLToPath(new URL('../../lambda/api/index.ts', import.meta.url)),
      runtime: lambda.Runtime.NODEJS_22_X,
      bundling: {
        format: OutputFormat.ESM,
        externalModules: ['@aws-sdk/client-dynamodb'],
        banner: "import {createRequire as makeRequire} from 'node:module';const require=makeRequire(import.meta.url);",
      },
      timeout: Duration.seconds(30),
      memorySize: 512,
      environment: {
        DATA_MODE: 'live', TABLE_NAME: table.tableName,
        SHARE_BUCKET: images.bucketName, SITE_URL: process.env.SITE_URL?.trim() ?? '',
        SES_FROM_ADDRESS: sender, WAKE_EMAIL: process.env.WAKE_EMAIL?.trim() || sender,
        RAILRADAR_MONTHLY_BUDGET: '450',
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
      actions:['s3:GetObject','s3:PutObject'], resources:[images.arnForObjects('share/*')],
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
      path: '/sources',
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
