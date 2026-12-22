const vscode = require('vscode');

const MANAGEMENT_URL = 'https://management.azure.com';
const MANAGEMENT_SCOPE = 'https://management.azure.com/.default';
const COST_API_VERSION = '2025-03-01';
const RESOURCES_API_VERSION = '2022-12-01';
const TIMEOUT_MILLISECONDS = 30 * 1000;

class NotSignedInError extends Error {}

class RequestFailedError extends Error {
    constructor(status, detail) {
        super(detail ? `Azure answered ${status}: ${detail}` : `Azure answered ${status}`);
        this.status = status;
    }
}

// Subscriptions in another directory need a token for that tenant
async function getToken(tenantId, askUser) {
    const scopes = tenantId ? [MANAGEMENT_SCOPE, `VSCODE_TENANT:${tenantId}`] : [MANAGEMENT_SCOPE];
    const session = await vscode.authentication.getSession('microsoft', scopes, askUser ? { createIfNone: true } : { silent: true });
    if (!session) {
        throw new NotSignedInError('Not signed in to Microsoft');
    }

    return session.accessToken;
}

async function callAzure(method, path, tenantId, askUser, body) {
    const token = await getToken(tenantId, askUser);
    const response = await fetch(MANAGEMENT_URL + path, {
        method,
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(TIMEOUT_MILLISECONDS)
    });

    if (response.status === 204) {
        return null;
    }

    if (!response.ok) {
        // Azure explains most failures in the body, which tells the user far more than the status code
        let detail = '';
        try {
            const failure = await response.json();
            if (failure && failure.error) {
                detail = [failure.error.code, failure.error.message].filter(Boolean).join(': ');
            }
        } catch {
            // No readable body; the status code will have to do
        }

        throw new RequestFailedError(response.status, detail);
    }

    return response.json();
}

// A sign-in only sees the subscriptions of one directory, so every directory the account belongs to is asked
async function listSubscriptions() {
    const tenants = await callAzure('GET', `/tenants?api-version=${RESOURCES_API_VERSION}`, null, true);
    const tenantIds = [null];
    for (const tenant of tenants && Array.isArray(tenants.value) ? tenants.value : []) {
        tenantIds.push(tenant.tenantId);
    }

    const subscriptions = new Map();
    for (const tenantId of tenantIds) {
        try {
            const result = await callAzure('GET', `/subscriptions?api-version=${RESOURCES_API_VERSION}`, tenantId, true);
            for (const subscription of result && Array.isArray(result.value) ? result.value : []) {
                subscriptions.set(subscription.subscriptionId, subscription);
            }
        } catch {
            // A directory we cannot sign in to simply has no subscriptions for us
        }
    }

    return Array.from(subscriptions.values());
}

async function listResourceGroups(subscriptionId, tenantId) {
    const result = await callAzure('GET', `/subscriptions/${subscriptionId}/resourcegroups?api-version=${RESOURCES_API_VERSION}`, tenantId, true);
    return result && Array.isArray(result.value) ? result.value : [];
}

function queryMonthToDate(scope, tenantId, askUser) {
    return callAzure('POST', `${scope}/providers/Microsoft.CostManagement/query?api-version=${COST_API_VERSION}`, tenantId, askUser, {
        type: 'ActualCost',
        timeframe: 'MonthToDate',
        dataset: {
            granularity: 'None',
            aggregation: { totalCost: { name: 'Cost', function: 'Sum' } }
        }
    });
}

module.exports = { listSubscriptions, listResourceGroups, queryMonthToDate, NotSignedInError, RequestFailedError };