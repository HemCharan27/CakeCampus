// Run with: npx tsx src/menuSearch.test.ts
import assert from 'node:assert/strict';
import { searchMenu } from './menuSearch';
import type { CakeItem } from './types';

const item = (name: string, category: string, flavours: string[], dietary: 'egg' | 'eggless', itemType: 'cake' | 'biscuit' = 'cake', description = ''): CakeItem => ({
  id: name, name, category, description, dietary, itemType, images: [], isAvailable: true,
  weights: [{ key: '1kg', price: 1 }], flavours: flavours.map(key => ({ key, extra: 0 })), toppings: [], addOns: []
});
const menu = [
  item('Royal Red Velvet Cream Cheese', 'Classic', ['Vanilla Cream'], 'egg', 'cake', 'Layered crimson cocoa sponge'),
  item('Pineapple Pastry', 'Fruit Pastries', ['Classic Pineapple'], 'eggless'),
  item('Belgian Truffle', 'Chocolate', ['Hazelnut'], 'egg'),
  item('Strawberry Pastry Cake', 'Fruit Pastries', ['Mixed Berry'], 'eggless'),
  item('Traditional Black Forest Cake', 'Classic', ['Dark Chocolate Core'], 'egg'),
  item('Honey Almond Delight', 'Premium', ['Honey Caramel'], 'eggless', 'cake', 'Made with crème fraîche'),
  item('Coconut Crunch Cookies', 'Traditional', ['Cardamom'], 'eggless', 'biscuit')
];
const names = (q: string) => searchMenu(menu, q).map(c => c.name.split(' ').slice(0, 2).join(' ')).join(', ');

const cases: [string, string][] = [
  ['red velvet cake', 'Royal Red'], ['Pineapple CAKES', 'Pineapple Pastry'], ['cake with strawberries', 'Strawberry Pastry'], ['almond cake', 'Honey Almond'],
  ['chocolate cake', 'Belgian Truffle, Traditional Black'], ['hazelnut', 'Belgian Truffle'], ['creme', 'Honey Almond'], ['blackforest', 'Traditional Black'],
  ['choclate', 'Belgian Truffle, Traditional Black'], ['choclet cake', 'Belgian Truffle, Traditional Black'], ['strawbery', 'Strawberry Pastry'], ['red velevt', 'Royal Red'], ['pinapple', 'Pineapple Pastry'],
  ['eggless almond', 'Honey Almond'], ['egless pineapple', 'Pineapple Pastry'], ['veg pineapple', 'Pineapple Pastry'], ['without egg almond', 'Honey Almond'],
  ['egg', 'Royal Red, Belgian Truffle, Traditional Black'], ['non veg', 'Royal Red, Belgian Truffle, Traditional Black'], ['non-veg velvet', 'Royal Red'],
  ['cookies', 'Coconut Crunch'], ['cooki', 'Coconut Crunch'], ['biscuits', 'Coconut Crunch'], ['almond 1 kg', 'Honey Almond'],
  ['pizza', ''], ['zzzz', '']
];
for (const [q, expected] of cases) assert.equal(names(q), expected, q);
assert.equal(searchMenu(menu, 'cakes').length, 6);
assert.equal(searchMenu(menu, 'pastry')[0].name, 'Pineapple Pastry');
console.log(`menu search: ${cases.length + 2} checks passed`);
