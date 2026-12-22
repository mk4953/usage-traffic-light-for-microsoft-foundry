const assert = require('node:assert');
const test = require('node:test');
const { parseCost, percentOfBudget } = require('../src/costParser');

test('adds up the cost and keeps the currency', () => {
    const cost = parseCost({
        properties: {
            columns: [{ name: 'Cost', type: 'Number' }, { name: 'Currency', type: 'String' }],
            rows: [[12.5, 'DKK'], [7.5, 'DKK']]
        }
    });

    assert.strictEqual(cost.amount, 20);
    assert.strictEqual(cost.currency, 'DKK');
});

test('no rows means nothing spent yet', () => {
    const cost = parseCost({ properties: { columns: [{ name: 'Cost', type: 'Number' }], rows: [] } });

    assert.strictEqual(cost.amount, 0);
    assert.strictEqual(parseCost(null), null);
});

test('percent of the budget, and none without a budget', () => {
    assert.strictEqual(percentOfBudget(60, 100), 60);
    assert.strictEqual(percentOfBudget(130, 100), 130);
    assert.strictEqual(percentOfBudget(60, 0), null);
});