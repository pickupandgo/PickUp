const { randomBytes } = require('node:crypto');
const { TestEnvironment } = require('jest-environment-node');
const { Client } = require('pg');

class IntegrationEnvironment extends TestEnvironment {
  async setup() {
    await super.setup();
    const template = new URL(process.env.MR_INTEGRATION_TEMPLATE_URL);
    const templateName = template.pathname.slice(1);
    if (!/^[a-zA-Z0-9_]+_test$/.test(templateName)) {
      throw new Error('Integration database template must have a simple name ending in _test');
    }

    // Each file gets the same migrated and permissioned starting state. Tests in a
    // single file still share state where their lifecycle assertions depend on it.
    const databaseName = `mr_suite_${randomBytes(12).toString('hex')}_test`;
    const admin = new URL(template);
    admin.pathname = '/postgres';
    await this.query(admin, `CREATE DATABASE "${databaseName}" TEMPLATE "${templateName}"`);
    this.database = { admin, databaseName };
    const databaseUrl = new URL(template);
    databaseUrl.pathname = '/' + databaseName;
    this.global.process.env.TEST_DATABASE_URL = databaseUrl.toString();
  }

  async teardown() {
    try {
      if (this.database) {
        const { admin, databaseName } = this.database;
        await this.query(admin, `DROP DATABASE "${databaseName}" WITH (FORCE)`);
      }
    } finally {
      await super.teardown();
    }
  }

  async query(url, sql) {
    const client = new Client({ connectionString: url.toString() });
    await client.connect();
    try {
      await client.query(sql);
    } finally {
      await client.end();
    }
  }
}

module.exports = IntegrationEnvironment;
