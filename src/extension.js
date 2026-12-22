const vscode = require('vscode');
const azure = require('./azureCost');
const { parseCost, percentOfBudget } = require('./costParser');

// Azure refreshes cost data about every four hours, so asking more often gives the same answer
const REFRESH_MILLISECONDS = 4 * 60 * 60 * 1000;
const WARNING_PERCENT = 75;
const MAX_PERCENT = 100;
const SCOPE_KEY = 'scope';
const CONFIGURATION_SECTION = 'foundryUsageStatus';
const BUDGET_SETTING = 'monthlyBudget';

let statusBarItem;
let refreshTimer;
let storage;
let isRefreshing = false;
let nextClick = 'refresh';

function activate(context) {
    storage = context.globalState;
    statusBarItem = vscode.window.createStatusBarItem('foundryUsageStatus', vscode.StatusBarAlignment.Right, 100);
    statusBarItem.name = 'Foundry Cost';
    statusBarItem.command = 'foundryUsageStatus.click';
    statusBarItem.text = '$(sync~spin) Foundry';
    statusBarItem.show();

    refreshTimer = setInterval(() => refresh(false), REFRESH_MILLISECONDS);

    context.subscriptions.push(
        statusBarItem,
        vscode.commands.registerCommand('foundryUsageStatus.click', onClick),
        vscode.commands.registerCommand('foundryUsageStatus.refresh', () => refresh(true)),
        vscode.commands.registerCommand('foundryUsageStatus.chooseScope', chooseScope),
        vscode.commands.registerCommand('foundryUsageStatus.setBudget', setBudget),
        vscode.authentication.onDidChangeSessions(event => {
            if (event.provider.id === 'microsoft') {
                refresh(false);
            }
        }),
        vscode.workspace.onDidChangeConfiguration(event => {
            if (event.affectsConfiguration(CONFIGURATION_SECTION)) {
                refresh(false);
            }
        }),
        { dispose: () => clearInterval(refreshTimer) }
    );

    refresh(false);
    return { statusBarItem };
}

// The status bar item doubles as the setup guide: each click does the next missing step
async function onClick() {
    if (nextClick === 'chooseScope') {
        await chooseScope();
    } else if (nextClick === 'setBudget') {
        await setBudget();
    } else {
        await refresh(true);
    }
}

async function refresh(askUser) {
    if (isRefreshing) {
        return;
    }

    isRefreshing = true;
    try {
        const scope = storage.get(SCOPE_KEY);
        if (!scope) {
            await vscodeSignInCheck(askUser);
            showSetup('chooseScope', '$(gear) Foundry: choose subscription', 'Click to choose the subscription or resource group where your Foundry resource is.');
            return;
        }

        const cost = parseCost(await azure.queryMonthToDate(scope.id, scope.tenantId, askUser)) || { amount: 0, currency: '' };
        const budget = vscode.workspace.getConfiguration(CONFIGURATION_SECTION).get(BUDGET_SETTING);
        if (!(budget > 0)) {
            showSetup('setBudget', `$(gear) Foundry ${formatMoney(cost.amount, cost.currency)}: set budget`, 'Click to set how much you want to spend on Foundry each month.');
            return;
        }

        showCost(cost, budget, scope);
    } catch (error) {
        if (error instanceof azure.NotSignedInError) {
            showSetup('refresh', '$(account) Foundry: sign in', 'Click to sign in with the Microsoft account you use for Azure.');
        } else if (error instanceof azure.RequestFailedError && (error.status === 401 || error.status === 403)) {
            showProblem(`Azure did not share cost data. You need a role with cost access, such as Cost Management Reader, on the subscription or resource group.\n\n${error.message}`);
        } else if (error instanceof azure.RequestFailedError && error.status === 429) {
            showProblem('Azure asked us to slow down. The cost will be checked again later.');
        } else {
            showProblem(`Could not read the cost from Azure.\n\n${error.message}`);
        }
    } finally {
        isRefreshing = false;
    }
}

// Only used before a scope exists, to put the sign-in step first
async function vscodeSignInCheck(askUser) {
    const session = await vscode.authentication.getSession('microsoft', ['https://management.azure.com/.default'], askUser ? { createIfNone: true } : { silent: true });
    if (!session) {
        throw new azure.NotSignedInError('Not signed in to Microsoft');
    }
}

async function chooseScope() {
    try {
        const subscriptions = await azure.listSubscriptions();
        if (subscriptions.length === 0) {
            vscode.window.showWarningMessage('No Azure subscriptions were found for this Microsoft account.');
            return;
        }

        const subscription = await vscode.window.showQuickPick(
            subscriptions.map(item => ({ label: item.displayName, description: item.subscriptionId, item })),
            { title: 'Which subscription is your Foundry resource in?' }
        );
        if (!subscription) {
            return;
        }

        const groups = await azure.listResourceGroups(subscription.item.subscriptionId, subscription.item.tenantId);
        const choices = [{ label: 'The whole subscription', description: 'All costs in the subscription', id: subscription.item.id }];
        for (const group of groups) {
            choices.push({ label: group.name, description: 'Resource group', id: group.id });
        }

        const choice = await vscode.window.showQuickPick(choices, { title: 'Pick the resource group with your Foundry resource, or the whole subscription' });
        if (!choice) {
            return;
        }

        await storage.update(SCOPE_KEY, { id: choice.id, tenantId: subscription.item.tenantId, label: choice.label });
        await refresh(true);
    } catch (error) {
        vscode.window.showErrorMessage('Could not list your Azure subscriptions. Check that you are signed in.');
    }
}

async function setBudget() {
    const current = vscode.workspace.getConfiguration(CONFIGURATION_SECTION).get(BUDGET_SETTING);
    const answer = await vscode.window.showInputBox({
        title: 'Monthly Foundry budget',
        prompt: 'How much do you want to spend each month? Use your Azure billing currency.',
        value: current > 0 ? String(current) : '',
        validateInput: text => (Number(text.replace(',', '.')) > 0 ? null : 'Enter a number above 0')
    });
    if (!answer) {
        return;
    }

    await vscode.workspace.getConfiguration(CONFIGURATION_SECTION).update(BUDGET_SETTING, Number(answer.replace(',', '.')), vscode.ConfigurationTarget.Global);
}

function showCost(cost, budget, scope) {
    const percent = percentOfBudget(cost.amount, budget);

    nextClick = 'refresh';
    statusBarItem.text = `$(pulse) Foundry ${percent}% · ${formatMoney(cost.amount, cost.currency)}`;
    statusBarItem.backgroundColor = getBackgroundColor(percent);
    statusBarItem.color = percent >= WARNING_PERCENT ? undefined : new vscode.ThemeColor('charts.green');
    statusBarItem.tooltip = [
        getStatusText(percent),
        '',
        `This month: ${formatMoney(cost.amount, cost.currency)} of ${formatMoney(budget, cost.currency)}`,
        `Scope: ${scope.label}`,
        '',
        'Azure shows a cost 8 to 24 hours after the use.',
        `Updated ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}. Click to refresh.`
    ].join('\n');
}

function showSetup(click, text, tooltip) {
    nextClick = click;
    statusBarItem.text = text;
    statusBarItem.backgroundColor = undefined;
    statusBarItem.color = undefined;
    statusBarItem.tooltip = tooltip;
}

function showProblem(message) {
    nextClick = 'refresh';
    statusBarItem.text = '$(warning) Foundry';
    statusBarItem.backgroundColor = undefined;
    statusBarItem.color = undefined;
    statusBarItem.tooltip = message + '\n\nClick to try again.';
}

function formatMoney(amount, currency) {
    if (!currency) {
        return amount.toFixed(2);
    }

    try {
        return new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(amount);
    } catch {
        return `${amount.toFixed(2)} ${currency}`;
    }
}

function getStatusText(percent) {
    if (percent >= MAX_PERCENT) {
        return 'Budget used up';
    }

    if (percent >= WARNING_PERCENT) {
        return 'Close to the budget';
    }

    return 'Plenty left';
}

function getBackgroundColor(percent) {
    if (percent >= MAX_PERCENT) {
        return new vscode.ThemeColor('statusBarItem.errorBackground');
    }

    if (percent >= WARNING_PERCENT) {
        return new vscode.ThemeColor('statusBarItem.warningBackground');
    }

    return undefined;
}

module.exports = { activate };