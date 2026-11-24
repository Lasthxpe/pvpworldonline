import fs from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';

// Dev-only parser supplied explicitly; never a runtime application dependency.
const [parserFile, coverageFile, destination] = process.argv.slice(2);
const {parse} = await import(pathToFileURL(path.resolve(parserFile)).href);
const coverage = JSON.parse(await fs.readFile(coverageFile, 'utf8'));
const root = path.resolve(import.meta.dirname, '..');
const directory = path.join(root, 'backend/coinremitter');
const files = (await fs.readdir(directory)).filter(file => file.endsWith('.js') && !file.endsWith('.test.js'));
files.push('../payment-fulfillment.js', '../payment-checkout-router.js','../payment-records.js','../payment-bindings.js','../payment-legacy-monitoring.js','../payment-history-page.js');
const functions = [], modules = [], graph = {};
const isFunction = node => ['FunctionDeclaration', 'FunctionExpression', 'ArrowFunctionExpression'].includes(node.type);
function children(node) {
  return Object.values(node).flatMap(value => Array.isArray(value) ? value : [value])
    .filter(value => value && typeof value === 'object' && typeof value.type === 'string');
}
function decisions(node, owner) {
  if (node !== owner && isFunction(node)) return 0;
  const kinds = ['IfStatement', 'ConditionalExpression', 'ForStatement', 'ForOfStatement', 'ForInStatement',
    'WhileStatement', 'DoWhileStatement', 'CatchClause', 'LogicalExpression'];
  const own = Number(kinds.includes(node.type) || node.type === 'SwitchCase' && !!node.test);
  return own + children(node).reduce((n, child) => n + decisions(child, owner), 0);
}
function walk(node, visit, parent) {
  visit(node, parent); for (const child of children(node)) walk(child, visit, node);
}
function functionCoverage(node, data) {
  const hits = [];
  for (const [key, branch] of Object.entries(data.branchMap)) {
    if (branch.line >= node.loc.start.line && branch.line <= node.loc.end.line) hits.push(...data.b[key]);
  }
  if (hits.length) return hits.filter(n => n > 0).length / hits.length;
  const matching = Object.entries(data.fnMap).filter(([, fn]) => fn.loc.end.line === node.loc.end.line &&
    fn.loc.end.column === node.loc.end.column);
  return Number(matching.some(([id]) => data.f[id] > 0));
}
for (const file of files) {
  const filename = path.join(directory, file), text = await fs.readFile(filename, 'utf8');
  const comments = [], ast = parse(text, {ecmaVersion: 'latest', sourceType: 'module', locations: true, onComment: comments});
  const data = coverage[filename]; if (!data) throw Error('Missing measured module: ' + file);
  let logical = 0; graph[file] = [];
  walk(ast, (node, parent) => {
    if ((node.type.endsWith('Statement') && !['BlockStatement', 'EmptyStatement'].includes(node.type)) ||
      ['VariableDeclaration', 'FunctionDeclaration', 'ClassDeclaration', 'ImportDeclaration'].includes(node.type)) logical++;
    if (node.type === 'ImportDeclaration') graph[file].push(node.source.value);
    if (!isFunction(node)) return;
    const cc = 1 + decisions(node.body, node), cov = functionCoverage(node, data);
    const name = node.id?.name ?? parent?.key?.name ?? 'callback@' + node.loc.start.line;
    functions.push({file, name, line: node.loc.start.line, cyclomatic: cc, branchCoverage: cov,
      crap: cc ** 2 * (1 - cov) ** 3 + cc});
  });
  const noComments = [...text];
  for (const comment of comments) for (let i = comment.start; i < comment.end; i++) if (noComments[i] !== '\n') noComments[i] = ' ';
  const physical = noComments.join('').split('\n').filter(line => line.trim()).length;
  const uncovered = Object.entries(data.b).filter(([, counts]) => counts.some(n => n === 0))
    .map(([id, counts]) => ({line: data.branchMap[id].line, counts}));
  modules.push({file, logicalLines: logical, physicalCodeLines: physical, uncoveredBranches: uncovered});
}
const visiting = new Set(), done = new Set();
function cycle(file) {
  if (visiting.has(file)) throw Error('Import cycle: ' + file);
  if (done.has(file)) return;
  visiting.add(file);
  for (const dependency of graph[file]) {const target=path.posix.normalize(path.posix.join(path.posix.dirname(file),dependency));if(dependency.startsWith('.')&&graph[target])cycle(target);}
  visiting.delete(file); done.add(file);
}
files.forEach(cycle);
const tooling = [];
for (const file of ['coinremitter-lab.mjs', 'coinremitter-mock.mjs', 'coinremitter-operator-state.mjs', 'coinremitter-wallet-mock.mjs',
  '../assets/payment-checkout.js','../assets/payment-provider-ui.js','../assets/payment-history.js','../assets/payment-checkout-state.js']) {
  const filename = path.join(root, 'scripts', file), text = await fs.readFile(filename, 'utf8');
  const ast = parse(text, {ecmaVersion: 'latest', sourceType: 'module', locations: true});
  const data = coverage[filename]; if (!data) throw Error('Missing measured operator module: ' + file);
  walk(ast, (node, parent) => {
    if (!isFunction(node)) return;
    const cc = 1 + decisions(node.body, node), cov = functionCoverage(node, data);
    tooling.push({file, name: node.id?.name ?? parent?.key?.name ?? 'callback@' + node.loc.start.line,
      line: node.loc.start.line, cyclomatic: cc, branchCoverage: cov, crap: cc ** 2 * (1 - cov) ** 3 + cc});
  });
}
const forbidden = [];
for (const file of ['adapter.js', 'invoice.js', 'values.js', 'evidence.js']) {
  for (const dependency of graph[file]) if (dependency.startsWith('../') || /service|domain|http|store|runtime/.test(dependency)) forbidden.push({file, dependency});
}
const violations = [...functions, ...tooling].filter(fn => fn.cyclomatic > 10 || fn.crap >= 10);
const result = {method: 'Classic AST CC: entry + if/conditional/loop/catch/nondefault-case/logical nodes; nested functions separate. Optional chaining/default arguments not counted. CRAP uses mapped V8 branch coverage within each function range (including nested ranges); fallback function hit for branchless functions.',
  tools: {acorn: '8.15.0', c8: '12.0.0', node: process.version}, modules, functions, tooling, graph,
  cycles: [], forbidden, violations, targetsAboveFive: functions.filter(fn => fn.cyclomatic > 5),
  maximumCC: Math.max(...functions.map(fn => fn.cyclomatic)), maximumCRAP: Math.max(...functions.map(fn => fn.crap))};
await fs.writeFile(destination, JSON.stringify(result, null, 2));
console.log(JSON.stringify({functions: functions.length, maxCC: result.maximumCC, maxCRAP: result.maximumCRAP,
  violations: violations.map(fn => ({file: fn.file, name: fn.name, line: fn.line, cc: fn.cyclomatic, crap: fn.crap})), forbidden}));
if (violations.length || forbidden.length || modules.some(mod => mod.logicalLines > 400)) process.exitCode = 1;
