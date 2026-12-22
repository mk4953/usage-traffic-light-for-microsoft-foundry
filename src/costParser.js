// The Query API names the cost column after the aggregation, so it is looked up instead of assumed
function parseCost(body) {
    const properties = body && body.properties;
    if (!properties || !Array.isArray(properties.columns) || !Array.isArray(properties.rows)) {
        return null;
    }

    let costIndex = -1;
    let currencyIndex = -1;
    properties.columns.forEach((column, index) => {
        if (column.name === 'Cost' || (costIndex === -1 && column.type === 'Number' && column.name !== 'UsageDate')) {
            costIndex = index;
        }

        if (column.name === 'Currency') {
            currencyIndex = index;
        }
    });

    if (costIndex === -1) {
        return null;
    }

    let amount = 0;
    let currency = '';
    for (const row of properties.rows) {
        amount += Number(row[costIndex]) || 0;
        if (currencyIndex !== -1 && row[currencyIndex]) {
            currency = String(row[currencyIndex]);
        }
    }

    return { amount, currency };
}

function percentOfBudget(amount, budget) {
    if (!(budget > 0)) {
        return null;
    }

    return Math.round((amount / budget) * 100);
}

module.exports = { parseCost, percentOfBudget };