# Usage Traffic Light for Microsoft Foundry

**Never blow your Foundry budget by surprise.** See how much of your monthly budget you have spent, right in the VS Code status bar.

![Demo: the status bar goes from green to yellow to red as the budget fills up](images/demo.gif)

## One look is enough

| You see | It means |
| --- | --- |
| ![Green status](images/status-green.png) | **Plenty left.** Keep building. |
| ![Yellow status](images/status-yellow.png) | **Close to the budget.** You have spent 75% or more. |
| ![Red status](images/status-red.png) | **Budget used up.** Time to check what is running. |

## What you get

- **Your spend this month:** the Azure cost of your Foundry resource group or subscription
- **Your own budget:** you decide what 100% means
- **Updates on its own:** every 4 hours, or when you click it

## Get started

1. Install this extension.
2. Click **Foundry: sign in** in the status bar and sign in with the Microsoft account you use for Azure.
3. Click again and pick the subscription, or the resource group with your Foundry resource.
4. Click again and type your monthly budget.

## Good to know

- **Costs are not live.** Azure shows a cost 8 to 24 hours after the use, so the status shows what Azure has billed so far.
- **You need cost access.** Your account needs a role that can read costs, such as Cost Management Reader, on the subscription or resource group.
- **Pick the resource group.** Models from partners show their cost on the resource group, not on the Foundry resource. Picking the whole subscription also counts everything else in it.

## Your data stays yours

The extension asks Azure Cost Management for your costs with the sign-in VS Code already has. It does not collect any data. The [source code](https://github.com/mk4953/usage-traffic-light-for-microsoft-foundry) is open for everyone to read.

## Settings and commands

| Setting or command | What it does |
| --- | --- |
| `foundryUsageStatus.monthlyBudget` | Your monthly budget, in your Azure billing currency. |
| **Foundry Cost: Choose Subscription or Resource Group** | Pick what to count. |
| **Foundry Cost: Set Monthly Budget** | Change your budget. |

---

This is an unofficial extension. It is not made or endorsed by Microsoft.
